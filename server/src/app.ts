import express from "express";
import cors from "cors";
import fieldsRouter from "./routes/fields.js";
import searchRouter from "./routes/search.js";
import mapRouter from "./routes/map.js";
import dashboardRouter from "./routes/dashboard.js";
import analyticsRouter from "./routes/analytics.js";
import eventsRouter from "./routes/events.js";
import reviewQueueRouter from "./routes/reviewQueue.js";
import conflictsRouter from "./routes/conflicts.js";
import reportsRouter from "./routes/reports.js";
import adminRouter from "./routes/admin.js";
import alertsRouter from "./routes/alerts.js";

export const app = express();

app.use(cors());
app.use(express.json({ limit: "5mb" }));

app.use((req, _res, next) => {
  console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${req.originalUrl}`);
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "crop-monitoring-platform-api", time: new Date().toISOString() });
});

app.use("/api/fields", fieldsRouter);
app.use("/api/search", searchRouter);
app.use("/api/map", mapRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/analytics", analyticsRouter);
app.use("/api/events", eventsRouter);
app.use("/api/review-queue", reviewQueueRouter);
app.use("/api/conflicts", conflictsRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/alerts", alertsRouter);

app.use((req, res) => {
  res.status(404).json({ error: "Not found", path: req.originalUrl });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(err.status ?? 500).json({ error: err.message ?? "Internal server error" });
});
