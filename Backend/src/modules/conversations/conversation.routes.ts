import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { requireDatabase } from "../../middleware/requireDatabase";
import { asyncHandler } from "../../utils/asyncHandler";
import {
  create,
  getMessages,
  list,
  remove,
  rename,
} from "./conversation.controller";

const router = Router();

router.use(requireDatabase, asyncHandler(requireAuth));
router.get("/", asyncHandler(list));
router.post("/", asyncHandler(create));
router.patch("/:id", asyncHandler(rename));
router.delete("/:id", asyncHandler(remove));
router.get("/:id/messages", asyncHandler(getMessages));

export default router;
