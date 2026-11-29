import { getAportesSer, getAporteSer, createAporteSer, patchAporteSer, deleteAporteSer, getAportesReporteSer } from "../services/aporte.service.js";
import { createValidation, integrityValidation, updateValidation } from "../validations/aporte.validations.js";
import { FECHA_ISO, DESCRIPCION_INGRESO, DESCRIPCION_COMPROMETIDO } from "../constants/aporte.constants.js";
import { calcularResumen, formatearFecha, generarExcelAportes, generarPdfAportes } from "../utils/aporte.utils.js";
import { idValidation } from "../validations/modules/id.validation.js";
import { handleErrorClient, handleErrorServer, handleSuccess } from "../handlers/responseHandlers.js";
import { AppDataSource } from "../config/configDb.js";
import UserEntity from "../entity/user.entity.js";
import CarreraEntity from "../entity/carrera.entity.js";
const isAdminRole = (role) => ["admin", "administrador"].includes(String(role).toLowerCase());
export async function createAporte(req, res) {
    try {
        const { id, carreraId: userCarreraId, rol, role } = req.user || {};
        const admin = isAdminRole(rol || role);
        if (!req.body)
            return handleErrorClient(res, 400, "datos no proporcionados");
        const { error } = integrityValidation.validate(req.body);
        if (error)
            return handleErrorClient(res, 400, "parametros invalidos", error.message);
        const result = createValidation.validate(req.body);
        if (result.error)
            return handleErrorClient(res, 400, "faltan parametros", result.error.message);
        const { descripcion_aporte, fecha_aporte, procedencia, monto, tipo, carreraId: bodyCarreraId, id_carrera } = req.body;
        // Solo un administrador puede elegir la carrera; el resto usa la suya
        let targetCarreraId = admin ? (bodyCarreraId || id_carrera || userCarreraId) : userCarreraId;
        // Si el token no trae carrera, se busca la del propio usuario
        if (!targetCarreraId && id) {
            const userRepo = AppDataSource.getRepository(UserEntity);
            const user = await userRepo.findOne({ where: { id } });
            if (user?.carreraId) {
                targetCarreraId = user.carreraId;
            }
        }
        // Solo un administrador sin carrera asignada toma la primera carrera registrada
        if (!targetCarreraId && admin) {
            const carreraRepo = AppDataSource.getRepository(CarreraEntity);
            const primerCarrera = await carreraRepo.findOne({ where: {} });
            if (primerCarrera) {
                targetCarreraId = primerCarrera.id_carrera;
            }
        }
        if (!targetCarreraId) {
            return handleErrorClient(res, 400, "No se encontró ninguna carrera disponible para asociar al aporte");
        }
        const { data, error: errSer } = await createAporteSer(descripcion_aporte, fecha_aporte, procedencia, Number(monto), Number(targetCarreraId), tipo);
        if (errSer)
            return handleErrorClient(res, 400, errSer);
        return handleSuccess(res, 201, "Aporte registrado exitosamente", data);
    }
    catch (error) {
        return handleErrorServer(res, 500, "error interno del servidor", error.message);
    }
}
export async function getAportes(req, res) {
    try {
        const { carreraId, rol, role } = req.user || {};
        const userRole = rol || role;
        // Solo un administrador puede consultar otra carrera por query
        const queryCarreraId = isAdminRole(userRole) && req.query.carreraId ? Number(req.query.carreraId) : carreraId;
        const Aportes = await getAportesSer(queryCarreraId, userRole);
        if (!Aportes)
            return handleErrorServer(res, 500, "Error interno del servidor");
        return handleSuccess(res, 200, "Aportes obtenidos exitosamente", Aportes);
    }
    catch (error) {
        return handleErrorServer(res, 500, "Error interno del servidor", error.message);
    }
}
export async function getAporteById(req, res) {
    try {
        const { carreraId, rol, role } = req.user || {};
        const userRole = rol || role;
        const { id_aporte } = req.params;
        if (!id_aporte || isNaN(Number(id_aporte))) {
            return handleErrorClient(res, 400, "el id del Aporte es inválido");
        }
        const Aporte = await getAporteSer(Number(id_aporte), carreraId, userRole);
        if (!Aporte)
            return handleErrorClient(res, 404, "Aporte no encontrado");
        return handleSuccess(res, 200, "Aporte encontrado", Aporte);
    }
    catch (error) {
        return handleErrorServer(res, 500, "Error interno del servidor", error.message);
    }
}
export async function patchAporteById(req, res) {
    try {
        const { carreraId, rol, role } = req.user || {};
        const userRole = rol || role;
        const esAdmin = isAdminRole(userRole);
        if (!req.body)
            return handleErrorClient(res, 400, "datos no proporcionados");
        const { id_aporte } = req.params;
        const validateId = idValidation.validate({ id: id_aporte });
        if (validateId.error)
            return handleErrorClient(res, 400, validateId.error.message);
        const { error } = integrityValidation.validate(req.body);
        if (error)
            return handleErrorClient(res, 400, "Parámetros invalidos", error.message);
        const result = updateValidation.validate(req.body);
        if (result.error)
            return handleErrorClient(res, 400, "faltó actualizar parametros", result.error.message);
        const Aporte = await getAporteSer(Number(id_aporte), carreraId, userRole);
        if (!Aporte)
            return handleErrorClient(res, 404, "Aporte no encontrada");
        const { carreraId: newCarreraId, id_carrera: newIdCarrera, ...restData } = req.body;
        const nuevaCarrera = newCarreraId || newIdCarrera;
        // Solo un administrador puede mover un aporte a otra carrera
        if (nuevaCarrera && !esAdmin && Number(nuevaCarrera) !== Number(carreraId)) {
            return handleErrorClient(res, 403, "No tienes permiso para cambiar la carrera de un aporte");
        }
        if (restData.monto !== undefined)
            restData.monto = Number(restData.monto);
        const eraEgreso = Aporte.tipo === "egreso";
        Object.assign(Aporte, restData);
        if (Aporte.tipo === "egreso") {
            // Si pasa de ingreso a egreso, la descripción debe venir en la petición
            const sinDescripcion = !eraEgreso && restData.descripcion_aporte === undefined;
            if (sinDescripcion || !String(Aporte.descripcion_aporte ?? "").trim()) {
                return handleErrorClient(res, 400, "La descripción es obligatoria para un egreso");
            }
        }
        else {
            const sigueComprometido = !eraEgreso && Aporte.descripcion_aporte === DESCRIPCION_COMPROMETIDO;
            Aporte.descripcion_aporte = sigueComprometido ? DESCRIPCION_COMPROMETIDO : DESCRIPCION_INGRESO;
        }
        if (nuevaCarrera && esAdmin) {
            Aporte.carreraId = Number(nuevaCarrera);
            Aporte.carrera = { id_carrera: Aporte.carreraId };
        }
        const actualizado = await patchAporteSer(Aporte);
        if (!actualizado.data)
            return handleErrorClient(res, 400, actualizado.message);
        return handleSuccess(res, 200, actualizado.message, actualizado.data);
    }
    catch (error) {
        return handleErrorServer(res, 500, "Error interno del servidor", error.message);
    }
}
export async function deleteAporteById(req, res) {
    try {
        const { carreraId, rol, role } = req.user || {};
        const userRole = rol || role;
        const { id_aporte } = req.params;
        if (!id_aporte || isNaN(Number(id_aporte))) {
            return handleErrorClient(res, 400, "El id del Aporte es inválido");
        }
        // Primero verifica que la pueda ver / pertenezca a su carrera
        const Aporte = await getAporteSer(Number(id_aporte), carreraId, userRole);
        if (!Aporte)
            return handleErrorClient(res, 404, "Aporte no encontrada");
        const result = await deleteAporteSer(Number(id_aporte));
        if (!result.result || result.result.affected < 1) {
            return handleErrorClient(res, 400, result.message);
        }
        return handleSuccess(res, 200, result.message);
    }
    catch (error) {
        return handleErrorServer(res, 500, "Error al eliminar el Aporte", error.message);
    }
}
async function cargarDatosReporte(req, res) {
    const { carreraId, rol, role } = req.user || {};
    const userRole = rol || role;
    const { desde, hasta, carreraId: queryCarrera } = req.query;
    if (desde !== undefined && (typeof desde !== "string" || !FECHA_ISO.test(desde))) {
        handleErrorClient(res, 400, "El parámetro 'desde' debe tener formato YYYY-MM-DD");
        return null;
    }
    if (hasta !== undefined && (typeof hasta !== "string" || !FECHA_ISO.test(hasta))) {
        handleErrorClient(res, 400, "El parámetro 'hasta' debe tener formato YYYY-MM-DD");
        return null;
    }
    if (desde && hasta && desde > hasta) {
        handleErrorClient(res, 400, "'desde' no puede ser posterior a 'hasta'");
        return null;
    }
    let carreraFiltro;
    if (queryCarrera !== undefined) {
        carreraFiltro = Number(queryCarrera);
        if (!Number.isInteger(carreraFiltro) || carreraFiltro <= 0) {
            handleErrorClient(res, 400, "El parámetro 'carreraId' es inválido");
            return null;
        }
    }
    const aportes = await getAportesReporteSer(carreraId, userRole, {
        carreraId: carreraFiltro,
        desde: desde,
        hasta: hasta,
    });
    if (!aportes) {
        handleErrorServer(res, 500, "Error interno del servidor");
        return null;
    }
    const periodo = desde || hasta
        ? `Período: ${desde ? formatearFecha(desde) : "inicio"} al ${hasta ? formatearFecha(hasta) : "hoy"}`
        : "Período: todos los movimientos";
    return { aportes, periodo };
}
export async function getSaldoAportes(req, res) {
    try {
        const datos = await cargarDatosReporte(req, res);
        if (!datos)
            return;
        return handleSuccess(res, 200, "Balance calculado exitosamente", calcularResumen(datos.aportes));
    }
    catch (error) {
        return handleErrorServer(res, 500, "Error interno del servidor", error.message);
    }
}
export async function descargarReportePdf(req, res) {
    try {
        const datos = await cargarDatosReporte(req, res);
        if (!datos)
            return;
        const buffer = await generarPdfAportes(datos.aportes, { periodo: datos.periodo });
        const nombre = `contabilidad_${new Date().toISOString().slice(0, 10)}.pdf`;
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);
        return res.status(200).send(buffer);
    }
    catch (error) {
        return handleErrorServer(res, 500, "Error al generar el reporte PDF", error.message);
    }
}
export async function descargarReporteExcel(req, res) {
    try {
        const datos = await cargarDatosReporte(req, res);
        if (!datos)
            return;
        const buffer = await generarExcelAportes(datos.aportes, { periodo: datos.periodo });
        const nombre = `contabilidad_${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);
        return res.status(200).send(buffer);
    }
    catch (error) {
        return handleErrorServer(res, 500, "Error al generar el reporte Excel", error.message);
    }
}
