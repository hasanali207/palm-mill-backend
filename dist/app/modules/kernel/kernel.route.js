"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KernelRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const kernel_controller_1 = require("./kernel.controller");
const router = express_1.default.Router();
const WRITE_ROLES = millHelpers_1.MILL_ROLES.OPERATOR;
const READ_ROLES = millHelpers_1.MILL_ROLES.READ;
router.post("/", (0, auth_1.default)(...WRITE_ROLES), kernel_controller_1.KernelControllers.createKernelRecord);
router.get("/", (0, auth_1.default)(...READ_ROLES), kernel_controller_1.KernelControllers.getKernelRecords);
router.patch("/:id", (0, auth_1.default)(...WRITE_ROLES), kernel_controller_1.KernelControllers.updateKernelRecord);
exports.KernelRoutes = router;
// app routes-e:  { path: "/kernels", route: KernelRoutes }
