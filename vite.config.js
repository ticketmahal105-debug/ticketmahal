import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import createOrderHandler from './api/create-ngenius-order.js';
import verifyPaymentHandler from './api/verify-ngenius-payment.js';
import webhookHandler from './api/ngenius-webhook.js';
import seatHoldHandler from './api/seat-hold.js';
import ticketAccessHandler from './api/ticket-access.js';
import adminBookingsHandler from './api/admin-bookings.js';
import adminEventsHandler from './api/admin-events.js';
import adminPromoCodesHandler from './api/admin-promo-codes.js';
import eventMetaHandler, { renderEventMetaHtml } from './api/event-meta.js';
import cartHandler from './api/cart.js';
import sitemapHandler from './api/sitemap.js';

function adaptServerlessHandler(handler) {
  return async (req, res) => {
    // Populate req.query from req.url for Vercel/serverless compatibility
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      req.query = Object.fromEntries(parsedUrl.searchParams.entries());
    } catch (_) {
      req.query = {};
    }

    const execute = async (bodyString) => {
      try {
        req.body = bodyString ? JSON.parse(bodyString) : {};
      } catch (_) {
        req.body = {};
      }

      const mockRes = {
        status(code) {
          res.statusCode = code;
          return this;
        },
        setHeader(k, v) {
          res.setHeader(k, v);
          return this;
        },
        json(data) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data));
        },
        end(data) {
          res.end(data);
        }
      };

      try {
        await handler(req, mockRes);
      } catch (e) {
        console.error('Vite API proxy error:', e);
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, error: e.message }));
      }
    };

    if (req.method === 'GET' || req.method === 'HEAD' || req.readableEnded) {
      return execute('');
    }

    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => execute(body));
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Populate process.env with loaded env for server-side handlers
  Object.assign(process.env, env);

  return {
    plugins: [
      react(),
      {
        name: 'ngenius-backend-api',
        configureServer(server) {
          server.middlewares.use('/api/create-ngenius-order', adaptServerlessHandler(createOrderHandler));
          server.middlewares.use('/api/verify-ngenius-payment', adaptServerlessHandler(verifyPaymentHandler));
          server.middlewares.use('/api/ngenius-webhook', adaptServerlessHandler(webhookHandler));
          server.middlewares.use('/api/create-demo-booking', adaptServerlessHandler((req, res) => {
            req.query = req.query || {};
            req.query.action = 'demo';
            return createOrderHandler(req, res);
          }));
          server.middlewares.use('/api/seat-hold', adaptServerlessHandler(seatHoldHandler));
          server.middlewares.use('/api/verify-ticket', adaptServerlessHandler((req, res) => {
            req.query = req.query || {};
            req.query.action = 'verify';
            return ticketAccessHandler(req, res);
          }));
          server.middlewares.use('/api/ticket-access', adaptServerlessHandler(ticketAccessHandler));
          server.middlewares.use('/api/admin-bookings', adaptServerlessHandler(adminBookingsHandler));
          server.middlewares.use('/api/admin-events', adaptServerlessHandler(adminEventsHandler));
          server.middlewares.use('/api/admin-venues', adaptServerlessHandler((req, res) => {
            req.query = req.query || {};
            req.query.entity = 'venues';
            return adminEventsHandler(req, res);
          }));
          server.middlewares.use('/api/admin-categories', adaptServerlessHandler((req, res) => {
            req.query = req.query || {};
            req.query.entity = 'categories';
            return adminEventsHandler(req, res);
          }));
          server.middlewares.use('/api/admin-promo-codes', adaptServerlessHandler(adminPromoCodesHandler));
          server.middlewares.use('/api/event-meta', adaptServerlessHandler(eventMetaHandler));
          server.middlewares.use('/api/cart', adaptServerlessHandler(cartHandler));
          server.middlewares.use('/api/sitemap', adaptServerlessHandler(sitemapHandler));
          server.middlewares.use('/sitemap.xml', adaptServerlessHandler(sitemapHandler));

          // Serve initial HTML with event-specific Open Graph tags for /events/:slug (QA #26)
          server.middlewares.use(async (req, res, next) => {
            try {
              const pathname = (req.url || '').split('?')[0];
              const match = req.method === 'GET' && pathname.match(/^\/events\/([^/]+)\/?$/i);
              if (!match) return next();

              const slug = decodeURIComponent(match[1]);
              const templatePath = path.resolve(process.cwd(), 'index.html');
              const rawHtml = fs.readFileSync(templatePath, 'utf8');
              const { html: withOg } = await renderEventMetaHtml({ slug, templateHtml: rawHtml, req });
              const transformed = await server.transformIndexHtml(req.url, withOg);

              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(transformed);
            } catch (err) {
              next(err);
            }
          });
        }
      }
    ],
    server: {
      host: true,
      port: 5190,
    },
  };
});
