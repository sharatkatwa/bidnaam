import { requestReset, resetPassword } from "../controllers/reset.js";
import { body } from "express-validator";
import { validate } from "../../../middlewares/validate.middleware.js";
import { Router } from "express";
import {
  register,
  login,
  logout,
  refresh,
  me,
} from "../controllers/auth.controller.js";
import { authenticate } from "../../../middlewares/auth.middleware.js";
import {
  registerValidator,
  loginValidator,
} from "../validators/auth.validator.js";

const router = Router();

router.post("/forgot-password", body("email").isEmail().normalizeEmail(), validate, requestReset);
router.post("/reset-password", body("token").isHexadecimal().isLength({ min: 64, max: 64 }),
  body("password").isString().isLength({ min: 8, max: 72 }), validate, resetPassword);
router.post("/register", registerValidator, register);
router.post("/login", loginValidator, login);
router.post("/logout", logout);
router.post("/refresh", refresh);
router.get("/me", authenticate, me);

export default router;
