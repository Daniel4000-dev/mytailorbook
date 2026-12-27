-- PRODUCTION ONLY STEP 2: RLS parity with staging (run after step 1 and after testing)
-- Review before running. Additive and idempotent: no DROP TABLE / DROP COLUMN, no data deleted.
-- Runs in ONE transaction: if anything fails, everything rolls back.
BEGIN;

-- ---- Branch-scoped policies for tables created before branches existed ----
DROP POLICY IF EXISTS "Users can access their shop's inventory" ON inventory;
DROP POLICY IF EXISTS "Users can view their shop's inventory" ON inventory;
DROP POLICY IF EXISTS "Users can manage their shop's inventory" ON inventory;
CREATE POLICY "Users can view their shop's inventory" ON inventory FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can manage their shop's inventory" ON inventory FOR ALL USING (shop_id = ANY(current_branch_ids()));

DROP POLICY IF EXISTS "Users can access their shop's order materials" ON order_materials;
DROP POLICY IF EXISTS "Users can view their shop's order materials" ON order_materials;
DROP POLICY IF EXISTS "Users can manage their shop's order materials" ON order_materials;
CREATE POLICY "Users can view their shop's order materials" ON order_materials FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can manage their shop's order materials" ON order_materials FOR ALL USING (shop_id = ANY(current_branch_ids()));

DROP POLICY IF EXISTS "Users can manage their shop finished goods" ON finished_goods;
DROP POLICY IF EXISTS "Users can view their shop's finished goods" ON finished_goods;
DROP POLICY IF EXISTS "Users can manage their shop's finished goods" ON finished_goods;
CREATE POLICY "Users can view their shop's finished goods" ON finished_goods FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can manage their shop's finished goods" ON finished_goods FOR ALL USING (shop_id = ANY(current_branch_ids()));

DROP POLICY IF EXISTS "Users can manage their shop size charts" ON size_charts;
DROP POLICY IF EXISTS "Users can view their shop's size charts" ON size_charts;
DROP POLICY IF EXISTS "Users can insert their shop's size charts" ON size_charts;
DROP POLICY IF EXISTS "Users can delete their shop's size charts" ON size_charts;
CREATE POLICY "Users can view their shop's size charts" ON size_charts FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can insert their shop's size charts" ON size_charts FOR INSERT WITH CHECK (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can delete their shop's size charts" ON size_charts FOR DELETE USING (shop_id = ANY(current_branch_ids()));

-- ---- Finance lockdown (migration 0059): only OrgAdmin / BranchManager / Accountant ----
DROP POLICY IF EXISTS "Users can view their shop's expenses" ON expenses;
CREATE POLICY "Users can view their shop's expenses" ON expenses FOR SELECT USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can insert their shop's expenses" ON expenses;
CREATE POLICY "Users can insert their shop's expenses" ON expenses FOR INSERT WITH CHECK (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can update their shop's expenses" ON expenses;
CREATE POLICY "Users can update their shop's expenses" ON expenses FOR UPDATE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can delete their shop's expenses" ON expenses;
CREATE POLICY "Users can delete their shop's expenses" ON expenses FOR DELETE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));

DROP POLICY IF EXISTS "Users can update payments for their shops" ON payments;
CREATE POLICY "Users can update payments for their shops" ON payments FOR UPDATE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can delete payments for their shops" ON payments;
CREATE POLICY "Users can delete payments for their shops" ON payments FOR DELETE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));

NOTIFY pgrst, 'reload schema';
COMMIT;
