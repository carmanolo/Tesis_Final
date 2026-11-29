import { Router } from "express";
import { createPrestamo, devolverPrestamo, deletePrestamo } from "../controllers/prestamo.controller.js";
import { authenticateJwt } from "../middleware/authentication.middleware.js";
import { authorizeRoles } from "../middleware/authorization.middleware.js";

const router = Router();

router.use(authenticateJwt);


router.post("/crear", authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee", "tesorero cee", "vocal cee"), createPrestamo);
router.patch("/devolver/:id_prestamo", authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee", "tesorero cee", "vocal cee"), devolverPrestamo);
router.delete("/eliminar/:id_prestamo", authorizeRoles("presidente cee", "vicepresidente cee", "secretario cee", "tesorero cee", "vocal cee"), deletePrestamo);

export default router;
