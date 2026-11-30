-- ============================================================================
-- 008_user_management_rpc.sql
-- Admin User Management RPCs (Create User, Update Role/Status, Reset Password / Kode Keluarga)
-- Seluruh fungsi berjalan SECURITY DEFINER & wajib dicek public.is_admin()
-- ============================================================================

-- 1. Buat akun pengurus baru langsung dari menu Kelola Akun (tanpa email asli)
CREATE OR REPLACE FUNCTION public.admin_create_user(
  p_username TEXT,
  p_full_name TEXT,
  p_role public.app_role,
  p_password TEXT,
  p_phone TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_clean_username TEXT;
  v_email TEXT;
  v_user_id UUID := gen_random_uuid();
  v_instance_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat membuat akun pengguna baru.';
  END IF;

  v_clean_username := LOWER(REGEXP_REPLACE(TRIM(p_username), '[^a-z0-9._-]', '', 'g'));
  IF LENGTH(v_clean_username) < 3 THEN
    RAISE EXCEPTION 'Username minimal 3 karakter (huruf/angka tanpa spasi).';
  END IF;

  IF p_password IS NULL OR LENGTH(p_password) < 6 THEN
    RAISE EXCEPTION 'Password minimal 6 karakter.';
  END IF;

  IF p_full_name IS NULL OR LENGTH(TRIM(p_full_name)) < 2 THEN
    RAISE EXCEPTION 'Nama lengkap wajib diisi.';
  END IF;

  v_email := v_clean_username || '@jtw16.local';

  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) OR
     EXISTS (SELECT 1 FROM public.profiles WHERE username = v_clean_username) THEN
    RAISE EXCEPTION 'Username "%" sudah digunakan. Pilih username lain.', v_clean_username;
  END IF;

  SELECT COALESCE(
    (SELECT instance_id FROM auth.users LIMIT 1),
    '00000000-0000-0000-0000-000000000000'::uuid
  ) INTO v_instance_id;

  INSERT INTO auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change
  ) VALUES (
    v_user_id,
    v_instance_id,
    'authenticated',
    'authenticated',
    v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', v_clean_username,
      'full_name', TRIM(p_full_name),
      'role', p_role::text
    ),
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
    'email',
    now(),
    now(),
    now()
  );

  INSERT INTO public.profiles (id, username, full_name, role, phone, is_active)
  VALUES (v_user_id, v_clean_username, TRIM(p_full_name), p_role, NULLIF(TRIM(COALESCE(p_phone, '')), ''), TRUE)
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    phone = EXCLUDED.phone,
    is_active = TRUE;

  PERFORM public._write_audit_log(
    'USER_CREATED',
    'profiles',
    v_user_id,
    NULL,
    jsonb_build_object('username', v_clean_username, 'full_name', TRIM(p_full_name), 'role', p_role)
  );

  RETURN v_user_id;
END;
$$;

-- 2. Edit nama, role, nomor HP, atau status aktif/nonaktif akun
CREATE OR REPLACE FUNCTION public.admin_update_user(
  p_user_id UUID,
  p_full_name TEXT,
  p_role public.app_role,
  p_is_active BOOLEAN,
  p_phone TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.profiles%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat mengubah data akun pengguna.';
  END IF;

  SELECT * INTO v_old FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun pengguna tidak ditemukan.';
  END IF;

  IF p_user_id = auth.uid() AND (p_role <> 'ADMIN' OR NOT p_is_active) THEN
    RAISE EXCEPTION 'Anda tidak dapat menurunkan role atau menonaktifkan akun Admin yang sedang Anda pakai.';
  END IF;

  UPDATE public.profiles
  SET
    full_name = TRIM(p_full_name),
    role = p_role,
    is_active = p_is_active,
    phone = NULLIF(TRIM(COALESCE(p_phone, '')), '')
  WHERE id = p_user_id;

  PERFORM public._write_audit_log(
    'USER_UPDATED',
    'profiles',
    p_user_id,
    jsonb_build_object('full_name', v_old.full_name, 'role', v_old.role, 'is_active', v_old.is_active),
    jsonb_build_object('full_name', TRIM(p_full_name), 'role', p_role, 'is_active', p_is_active)
  );
END;
$$;

-- 3. Reset password akun pengurus atau ganti Kode Keluarga (untuk akun 'anggota')
CREATE OR REPLACE FUNCTION public.admin_reset_user_password(
  p_user_id UUID,
  p_new_password TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat mereset password pengguna.';
  END IF;

  IF p_new_password IS NULL OR LENGTH(p_new_password) < 6 THEN
    RAISE EXCEPTION 'Password / Kode Keluarga baru minimal 6 karakter.';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun pengguna tidak ditemukan.';
  END IF;

  UPDATE auth.users
  SET
    encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
  WHERE id = p_user_id;

  PERFORM public._write_audit_log(
    'USER_PASSWORD_RESET',
    'profiles',
    p_user_id,
    NULL,
    jsonb_build_object('username', v_target.username, 'role', v_target.role)
  );
END;
$$;
