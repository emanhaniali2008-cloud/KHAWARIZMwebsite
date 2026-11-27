import express, { type ErrorRequestHandler, type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "مسار API غير موجود." });
});

const apiErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  logger.error({ err: error }, "API request failed");
  if (res.headersSent) return;
  const status = Number((error as { status?: unknown })?.status);
  res.status(Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500)
    .json({ error: "تعذر معالجة الطلب. يرجى المحاولة مرة أخرى." });
};
app.use(apiErrorHandler);

export default app;
