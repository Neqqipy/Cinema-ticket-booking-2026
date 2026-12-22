import express from 'express';
import {
  AutocompleteMoviesQuerySchema,
  CatalogIdParamSchema,
  CreateGenreBodySchema,
  CreateMovieBodySchema,
  ListGenresQuerySchema,
  ListMoviesQuerySchema,
  MovieLookupParamSchema,
  MovieSearchQuerySchema,
  UpdateGenreBodySchema,
  UpdateMovieBodySchema,
} from '@cinema/shared-schemas/catalog';
import { validateBody } from '../../http/validate.js';
import { createAdminGuard, validateParams, validateQuery } from './catalog.http.js';

/**
 * Router CRUD Thể loại phim (`/api/v1/genres`).
 */
export function createGenresRouter({ genresService, requireAdmin }) {
  const router = express.Router();
  const adminOnly = createAdminGuard(requireAdmin);

  router.get('/', validateQuery(ListGenresQuerySchema), async (req, res) => {
    const result = await genresService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(CatalogIdParamSchema), async (req, res) => {
    const data = await genresService.getById(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.post('/', adminOnly, validateBody(CreateGenreBodySchema), async (req, res) => {
    const data = await genresService.create(req.body);
    res.status(201).json({ data });
  });

  router.patch(
    '/:id',
    adminOnly,
    validateParams(CatalogIdParamSchema),
    validateBody(UpdateGenreBodySchema),
    async (req, res) => {
      const data = await genresService.update(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.delete('/:id', adminOnly, validateParams(CatalogIdParamSchema), async (req, res) => {
    await genresService.remove(req.validatedParams.id);
    res.status(204).end();
  });

  return router;
}

/**
 * Router CRUD Phim, Autocomplete và Tìm kiếm đa tiêu chí (`/api/v1/movies`).
 */
export function createMoviesRouter({ moviesService, requireAdmin }) {
  const router = express.Router();
  const adminOnly = createAdminGuard(requireAdmin);

  router.get('/', validateQuery(ListMoviesQuerySchema), async (req, res) => {
    const result = await moviesService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/autocomplete', validateQuery(AutocompleteMoviesQuerySchema), async (req, res) => {
    const result = await moviesService.autocomplete(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/search', validateQuery(MovieSearchQuerySchema), async (req, res) => {
    const result = await moviesService.search(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(MovieLookupParamSchema), async (req, res) => {
    const data = await moviesService.getByIdOrSlug(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.post('/', adminOnly, validateBody(CreateMovieBodySchema), async (req, res) => {
    const data = await moviesService.create(req.body);
    res.status(201).json({ data });
  });

  router.patch(
    '/:id',
    adminOnly,
    validateParams(CatalogIdParamSchema),
    validateBody(UpdateMovieBodySchema),
    async (req, res) => {
      const data = await moviesService.update(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.delete('/:id', adminOnly, validateParams(CatalogIdParamSchema), async (req, res) => {
    await moviesService.remove(req.validatedParams.id);
    res.status(204).end();
  });

  return router;
}
