import { Router } from "express";
import { getReuniones, createReunion, patchReunionById, deleteReunionById} from "../controllers/reunion.controller.js";
import { getContenidoActa, guardarContenidoActa, exportarActa, finalizarActa } from "../controllers/acta.controller.js";
import { authenticateJwt } from "../middleware/authentication.middleware.js";
import { authorizeRoles } from "../middleware/authorization.middleware.js";

const router = Router();

router.use(authenticateJwt);

router.get("/", getReuniones);
router.get("/:id_reunion/acta/contenido", getContenidoActa);
router.get("/:id_reunion/acta/exportar",  authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee"), exportarActa);
router.post("/crear", authorizeRoles( "presidente cee", "vicepresidente cee", "secretario cee"), createReunion);
router.post("/:id_reunion/acta/finalizar", authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee"), finalizarActa);
router.patch("/editar/:id_reunion", authorizeRoles("administrador", "presidente cee", "secretario cee", "vicepresidente cee"), patchReunionById);
router.patch("/:id_reunion/acta/contenido", authorizeRoles("presidente cee", "secretario cee", "vicepresidente cee"), guardarContenidoActa);
router.delete("/eliminar/:id_reunion", authorizeRoles( "presidente cee", "secretario cee", "vicepresidente cee"), deleteReunionById);


export default router; 