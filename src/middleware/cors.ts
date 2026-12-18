import cors from "cors";

const corsMiddleware = cors({
  origin: process.env.FRONTEND_ORIGIN,
  methods: ["GET", "POST", "DELETE"],
  credentials: true,
});

export default corsMiddleware;
