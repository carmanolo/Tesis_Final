import { Router } from "express";
import { createMaterial, getMateriales, getMaterialById, patchMaterialById, deleteMaterialById } from "../controllers/material.controller.js";
import { authenticateJwt } from "../middleware/authentication.middleware.js";
import { authorizeRoles } from "../middleware/authorization.middleware.js";

const router = Router();

router.use(authenticateJwt);

router.get("/", getMateriales);
router.get("/:id_material", getMaterialById);

// Operaciones de gestión exclusivas para CEE y administrador
router.post("/crear/", authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee", "tesorero cee", "vocal cee"), createMaterial);
router.patch("/editar/:id_material", authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee", "tesorero cee", "vocal cee"), patchMaterialById);
router.delete("/eliminar/:id_material", authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee", "tesorero cee", "vocal cee"), deleteMaterialById);

export default router; 
