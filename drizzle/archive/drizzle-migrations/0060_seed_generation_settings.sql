-- P2: Seed versioned generation model, temperature, fallback, and post-validator settings.
-- Idempotent seed only: ON CONFLICT (key) DO NOTHING preserves any admin-modified values.
-- Defaults match the hardcoded fallbacks in supabase/functions/generate-menu/post-validate.ts.

INSERT INTO public.app_settings (
  key,
  group_name,
  value_type,
  value,
  constraints,
  description,
  affects,
  is_public,
  audit_only
)
VALUES
  (
    'generation.model',
    'generation',
    'ref',
    '"google/gemini-2.5-flash"'::jsonb,
    '{}'::jsonb,
    '{"en":"Primary AI gateway model ID for menu generation","zh":"菜单生成使用的主 AI 网关模型 ID"}'::jsonb,
    ARRAY['generate-menu']::text[],
    false,
    false
  ),
  (
    'generation.fallback_model',
    'generation',
    'ref',
    '"none"'::jsonb,
    '{}'::jsonb,
    '{"en":"Optional fallback AI gateway model ID (use none to disable)","zh":"可选备用 AI 网关模型 ID（设为 none 禁用）"}'::jsonb,
    ARRAY['generate-menu']::text[],
    false,
    false
  ),
  (
    'generation.temperature_x100',
    'generation',
    'int',
    '90'::jsonb,
    '{"min":0,"max":200}'::jsonb,
    '{"en":"Generation temperature scaled by 100 (e.g. 90 = 0.90)","zh":"菜单生成温度（放大 100 倍的整数，例如 90 表示 0.90）"}'::jsonb,
    ARRAY['generate-menu']::text[],
    false,
    false
  ),
  (
    'generation.validator.dish_count_mode',
    'generation',
    'enum',
    '"enforce"'::jsonb,
    '{"enum":["off","log","enforce"]}'::jsonb,
    '{"en":"Post-generation dish-count validator mode (off, log, enforce)","zh":"生成后菜品数量校验模式（off / log / enforce）"}'::jsonb,
    ARRAY['generate-menu']::text[],
    false,
    false
  ),
  (
    'generation.validator.budget_mode',
    'generation',
    'enum',
    '"log"'::jsonb,
    '{"enum":["off","log","enforce"]}'::jsonb,
    '{"en":"Post-generation budget band validator mode (off, log, enforce)","zh":"生成后预算区间校验模式（off / log / enforce）"}'::jsonb,
    ARRAY['generate-menu']::text[],
    false,
    false
  ),
  (
    'generation.validator.budget_tolerance_pct',
    'generation',
    'int',
    '15'::jsonb,
    '{"min":0,"max":50}'::jsonb,
    '{"en":"Allowed percentage tolerance around the 90-100% budget target","zh":"围绕 90-100% 预算目标的允许浮动百分比"}'::jsonb,
    ARRAY['generate-menu']::text[],
    false,
    false
  ),
  (
    'generation.validator.allergen_mode',
    'generation',
    'enum',
    '"log"'::jsonb,
    '{"enum":["off","log","enforce"]}'::jsonb,
    '{"en":"Post-generation allergen keyword guardrail mode (off, log, enforce)","zh":"生成后过敏原关键词校验模式（off / log / enforce）"}'::jsonb,
    ARRAY['generate-menu']::text[],
    false,
    false
  )
ON CONFLICT (key) DO NOTHING;
