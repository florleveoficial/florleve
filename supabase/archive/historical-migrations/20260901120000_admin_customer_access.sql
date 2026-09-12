CREATE POLICY "Admins can view all customers"
  ON public.customers FOR SELECT TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');
