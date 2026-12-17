import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { requireDatabase } from "../../middleware/requireDatabase";
import { asyncHandler } from "../../utils/asyncHandler";
import { login, logout, me, register } from "./auth.controller";

const router = Router();

router.use(requireDatabase);
router.post("/register", asyncHandler(register));
router.post("/login", asyncHandler(login));
router.post("/logout", logout);
router.get("/me", asyncHandler(requireAuth), me);

export default router;
