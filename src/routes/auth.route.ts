import express from "express";

import { authLoginController } from "../controllers/auth/authLogin.controller";
import { authLogoutController } from "../controllers/auth/authLogout.controller";
import { authMeController } from "../controllers/auth/authMe.controller";
import { requireAuth } from "../middleware/auth";
import loginRateLimit from "../middleware/loginRateLimit";

const router = express.Router();

router.post("/login", loginRateLimit, authLoginController);
router.post("/logout", authLogoutController);
router.get("/me", requireAuth, authMeController);

export default router;
