import express from 'express';
import {
  CreateConcessionBodySchema,
  CreatePricingRuleBodySchema,
  ListConcessionsQuerySchema,
  ListPricingRulesQuerySchema,
  PricingIdParamSchema,
  UpdateConcessionBodySchema,
  UpdatePricingRuleBodySchema,
} from '@cinema/shared-schemas/pricing';
import { validateBody } from '../../http/validate.js';
import { createAdminGuard, validateParams, validateQuery } from './pricing.http.js';

/**
 * Router CRUD Quy tắc bảng giá vé (`/api/v1/pricing-rules`).
 */
export function createPricingRulesRouter({ pricingRulesService, requireAdmin }) {
  const router = express.Router();
  const adminOnly = createAdminGuard(requireAdmin);

  router.get('/', validateQuery(ListPricingRulesQuerySchema), async (req, res) => {
    const result = await pricingRulesService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(PricingIdParamSchema), async (req, res) => {
    const data = await pricingRulesService.getById(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.post('/', adminOnly, validateBody(CreatePricingRuleBodySchema), async (req, res) => {
    const data = await pricingRulesService.create(req.body);
    res.status(201).json({ data });
  });

  router.patch(
    '/:id',
    adminOnly,
    validateParams(PricingIdParamSchema),
    validateBody(UpdatePricingRuleBodySchema),
    async (req, res) => {
      const data = await pricingRulesService.update(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.delete('/:id', adminOnly, validateParams(PricingIdParamSchema), async (req, res) => {
    await pricingRulesService.remove(req.validatedParams.id);
    res.status(204).end();
  });

  return router;
}

/**
 * Router CRUD Combo bắp nước (`/api/v1/concessions`).
 */
export function createConcessionsRouter({ concessionsService, requireAdmin }) {
  const router = express.Router();
  const adminOnly = createAdminGuard(requireAdmin);

  router.get('/', validateQuery(ListConcessionsQuerySchema), async (req, res) => {
    const result = await concessionsService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(PricingIdParamSchema), async (req, res) => {
    const data = await concessionsService.getById(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.post('/', adminOnly, validateBody(CreateConcessionBodySchema), async (req, res) => {
    const data = await concessionsService.create(req.body);
    res.status(201).json({ data });
  });

  router.patch(
    '/:id',
    adminOnly,
    validateParams(PricingIdParamSchema),
    validateBody(UpdateConcessionBodySchema),
    async (req, res) => {
      const data = await concessionsService.update(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.delete('/:id', adminOnly, validateParams(PricingIdParamSchema), async (req, res) => {
    await concessionsService.remove(req.validatedParams.id);
    res.status(204).end();
  });

  return router;
}
