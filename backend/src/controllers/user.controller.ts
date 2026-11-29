import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import User from "../entity/user.entity.js";
import { createUserSer, getUsersSer, patchUserSer, deleteUserSer, getUserSer, enviarCorreoRegistroSer } from "../services/user.service.js";
import { encryptPassword } from "../helpers/bcrypt.helper.js";
import { AppDataSource } from "../config/configDb.js";
import { createValidation, integrityValidation, updateValidation } from "../validations/user.validations.js"
import { SHOW_ERRORS } from "../constants/ajustes.constants.js"
import { SESSION_SECRET } from "../config/configEnv.js";
import { idValidation } from "../validations/modules/id.validation.js";
import { handleErrorClient, handleErrorServer, handleSuccess } from "../handlers/responseHandlers.js";
import { USER_NO_ENCONTRADO, isRoleCEE } from "../constants/user.constants.js";
import { obtenerCarreraPorSigla, getCarreraSer } from "../services/carrera.service.js";
import { enviarCorreoRegistroCEE } from "../services/mail.service.js";

export async function createUser(req: Request, res: Response): Promise<any> {
  try {
    if (!req.body || !req.params) {
      return handleErrorClient(res, 400, "datos no proporcionados");
    }

    const sigla = req.body.sigla_carrera || req.body.siglaCarrera;
    if (sigla) {
      const carrera = await obtenerCarreraPorSigla(sigla);
      if (!carrera) {
        return handleErrorClient(res, 404, "La carrera especificada no existe");
      }
      req.body.carreraId = carrera.id_carrera;
      delete req.body.sigla_carrera;
      delete req.body.siglaCarrera;
    }

    if (!req.body.carreraId && req.body.id_carrera) {
      req.body.carreraId = Number(req.body.id_carrera);
    }

    const userRole = req.user?.role || req.user?.rol;
    let userCarreraId = req.user?.carreraId;

    if (userRole === "jefe de carrera") {
      if (!userCarreraId && req.user?.id) {
        const userRepo = AppDataSource.getRepository(User as any);
        const u = await userRepo.findOne({ where: { id: req.user.id } });
        if (u?.carreraId) {
          userCarreraId = u.carreraId;
          req.user.carreraId = u.carreraId;
        }
      }

      if (!userCarreraId) {
        return handleErrorClient(res, 403, "El jefe de carrera no tiene una carrera asignada");
      }

      if (req.body.carreraId && Number(req.body.carreraId) !== Number(userCarreraId)) {
        return handleErrorClient(res, 403, "Solo tiene permisos para crear usuarios de su respectiva carrera");
      }

      if (!req.body.carreraId) {
        req.body.carreraId = Number(userCarreraId);
      }

      if (req.body.role === "administrador") {
        return handleErrorClient(res, 403, "No tiene permisos para crear usuarios con rol administrador");
      }
    }

    const { username, email, password, role, carreraId } = req.body;

    const { error } = integrityValidation.validate(req.body);
    if (error) {
      return handleErrorClient(res, 400, "parametros invalidos", error.message);
    }

    let result = createValidation.validate(req.body);
    if (result.error) {
      return handleErrorClient(res, 400, "faltan parametros", result.error.message);
    }

    const { data: newUser, error: errSer } = await createUserSer(username, email, password, role, carreraId);
    if (errSer || !newUser) {
      if (errSer?.startsWith("Ya existe")) {
        return handleErrorClient(res, 409, errSer);
      }
      return handleErrorServer(res, 500, errSer || "error al registrar usuario");
    }
    newUser.password = undefined;

    if (isRoleCEE(role) && email) {
      enviarCorreoRegistroCEE(email, username, role).catch((err) => {
        console.error("Error al enviar correo automático de registro CEE al crear usuario:", err);
      });
    }

    return handleSuccess(res, 201, "Usuario registrado exitosamente", newUser.data || newUser);
  } catch (error: any) {
    console.error("error en registro de usuario");
    return handleErrorServer(res, 500, "error interno del servidor", error.message);
  }
}

export async function getUsers(req: Request, res: Response): Promise<any> {
  try {
    const userRole = req.user?.role || req.user?.rol;
    const userCarreraId = req.user?.carreraId;

    const userData = await getUsersSer(
      userRole === "jefe de carrera" ? userCarreraId : undefined,
      userRole
    );

    if (!userData) {
      return handleErrorClient(res, 400, "Usuarios no encontrados");
    }

    return handleSuccess(res, 200, "Usuarios obtenidos exitosamnete", userData[0]);
  } catch (error: any) {
    console.error("Error en user.controller.ts -> getUsers(): ", error);
    return res.status(500).json({ message: "Error interno del servidor." });
  }
}

export async function getUserById(req: Request, res: Response): Promise<any> {
  try {
    const userRepository = AppDataSource.getRepository(User as any);
    const { id } = req.params;
    const user = await userRepository.findOne({ where: { id: Number(id) } });

    if (!user) {
      return res.status(404).json({ message: "Usuario no encontrado." });
    }

    return res.status(200).json({ message: "Usuario encontrado: ", data: user });
  } catch (error: any) {
    console.error("Error en user.controller.ts -> getUserById(): ", error);
    return res.status(500).json({ message: "Error interno del servidor." });
  }
}

export async function patchUserById(req: Request, res: Response): Promise<any> {
  try {
    if (!req.params || !req.body) {
      return handleErrorClient(res, 400, "datos no prporcionados");
    }

    const { id } = req.params;
    if (!id) {
      return handleErrorClient(res, 400, "el id de usuario es obligatorio");
    }

    let validateId = idValidation.validate({ id: id });
    if (validateId.error) {
      if (SHOW_ERRORS) {
        console.error(validateId?.error?.cause || JSON.stringify(validateId?.error));
      }
      return handleErrorClient(res, 400, validateId?.error?.message || "Error desconocido");
    }

    const sigla = req.body.sigla_carrera || req.body.siglaCarrera;
    if (sigla) {
      const carrera = await obtenerCarreraPorSigla(sigla);
      if (carrera) {
        req.body.carreraId = carrera.id_carrera;
      }
      delete req.body.sigla_carrera;
      delete req.body.siglaCarrera;
    }

    if (!req.body.carreraId && req.body.id_carrera) {
      req.body.carreraId = Number(req.body.id_carrera);
    }

    if (!req.body.password || req.body.password.trim() === "") {
      delete req.body.password;
    }

    const { error } = integrityValidation.validate(req.body);
    if (error) {
      return handleErrorClient(res, 400, "Parámetros invalidos", error.message);
    }

    let result = updateValidation.validate(req.body);
    if (result.error) {
      return handleErrorClient(res, 400, "falto actualizar parametros", result.error.message);
    }

    const userUpdate = await getUserSer(Number(id));

    if (!userUpdate) {
      return handleErrorClient(res, 404, "Usuario no encontrado");
    }

    const rolAnterior = userUpdate.role;

    const userRole = req.user?.role || req.user?.rol;
    let userCarreraId = req.user?.carreraId;

    if (userRole === "jefe de carrera") {
      if (!userCarreraId && req.user?.id) {
        const userRepo = AppDataSource.getRepository(User as any);
        const u = await userRepo.findOne({ where: { id: req.user.id } });
        if (u?.carreraId) {
          userCarreraId = u.carreraId;
          req.user.carreraId = u.carreraId;
        }
      }

      if (!userCarreraId) {
        return handleErrorClient(res, 403, "El jefe de carrera no tiene una carrera asignada");
      }

      if (Number(userUpdate.carreraId) !== Number(userCarreraId)) {
        return handleErrorClient(res, 403, "Solo tiene permisos para editar usuarios de su respectiva carrera");
      }

      if (userUpdate.role === "administrador") {
        return handleErrorClient(res, 403, "No tiene permisos para editar usuarios administradores");
      }

      if (req.body.carreraId && Number(req.body.carreraId) !== Number(userCarreraId)) {
        return handleErrorClient(res, 403, "No puede cambiar a un usuario a una carrera distinta a la suya");
      }

      if (req.body.role === "administrador") {
        return handleErrorClient(res, 403, "No tiene permisos para asignar el rol administrador");
      }
    }

    if (req.body.carreraId) {
      const carreraExiste = await getCarreraSer(Number(req.body.carreraId));
      if (!carreraExiste) {
        return handleErrorClient(res, 404, "La carrera especificada no existe");
      }
      userUpdate.carreraId = Number(req.body.carreraId);
    }

    if (req.body.username) userUpdate.username = req.body.username;
    if (req.body.email) userUpdate.email = req.body.email;
    if (req.body.role) userUpdate.role = req.body.role;
    if (req.body.password && typeof req.body.password === "string" && req.body.password.trim() !== "") {
      userUpdate.password = await encryptPassword(req.body.password.trim());
    }

    const updateUser = await patchUserSer(userUpdate);
    if (!(updateUser.data)) {
      return handleErrorClient(res, 400, updateUser.message);
    }

    const nuevoRol = updateUser.data.role;
    const cambioACEE =
      isRoleCEE(nuevoRol) &&
      String(rolAnterior).toLowerCase().trim() !== String(nuevoRol).toLowerCase().trim();

    if (cambioACEE && updateUser.data.email) {
      enviarCorreoRegistroCEE(
        updateUser.data.email,
        updateUser.data.username,
        updateUser.data.role
      ).catch((err) => {
        console.error("Error al enviar correo automático de registro CEE:", err);
      });
    }

    return handleSuccess(res, 200, "Usuario actualizado con éxito", updateUser.data);
  } catch (error: any) {
    return handleErrorServer(res, 500, "Error interno del servidor", error.message);
  }
}

export async function deleteUserById(req: Request, res: Response): Promise<any> {
  try {
    const { id } = req.params;
    if (!id) {
      return handleErrorClient(res, 400, "El id del usuario es obligatorio");
    }

    const result = await deleteUserSer(Number(id));

    if (result && result.result && result.result.affected >= 1) {
      return handleSuccess(res, 200, "Usuario elimnado exitosamnete");
    }

    if (result.message === USER_NO_ENCONTRADO) {
      return handleSuccess(res, 404, result.message, result.result);
    }

    return handleErrorClient(res, 400, result.message, result.result);
  } catch (error: any) {
    return handleErrorServer(res, 500, "Error al elimar el usuario", error.message);
  }
}

export async function getProfile(req: Request, res: Response): Promise<any> {
  try {
    const userRepository = AppDataSource.getRepository(User as any);
    const userId = req.user?.id;
    const userEmail = req.user?.email;

    const user = await userRepository.findOne({ 
      where: userId ? { id: userId } : { email: userEmail },
      relations: { carreras: true } 
    });

    if (!user) {
      return res.status(404).json({ message: "Perfil no encontrado." });
    }

    const formattedUser = {
      id: user.id,
      username: user.username,
      email: user.email,
      rut: user.rut,
      role: user.role,
      carrera: user.carreras
        ? {
            id_carrera: user.carreras.id_carrera,
            nombre_carrera: user.carreras.nombre_carrera,
            sigla: user.carreras.sigla,
          }
        : null,
    };

    return res.status(200).json({ message: "Perfil encontrado: ", data: formattedUser });
  } catch (error: any) {
    console.error("Error en user.controller -> getProfile(): ", error);
    return res.status(500).json({ message: "Error interno del servidor" });
  }
}

export async function updateProfile(req: Request, res: Response): Promise<any> {
  try {
    const userRepository = AppDataSource.getRepository(User as any);
    const userId = req.user?.id;
    const userEmail = req.user?.email;

    if (!req.body || Object.keys(req.body).length === 0) {
      return handleErrorClient(res, 400, "Debes enviar al menos un campo para actualizar");
    }

    const { username, email, password } = req.body;

    // Validar solo los campos enviados
    const camposAValidar: Record<string, any> = {};
    if (username !== undefined) camposAValidar.username = username;
    if (email !== undefined) camposAValidar.email = email;
    if (password !== undefined) camposAValidar.password = password;

    const { error } = integrityValidation.validate(camposAValidar);
    if (error) {
      return handleErrorClient(res, 400, "Parámetros inválidos", error.message);
    }

    const user = await userRepository.findOne({
      where: userId ? { id: userId } : { email: userEmail },
      relations: { carreras: true }
    });

    if (!user) {
      return handleErrorClient(res, 404, "Perfil no encontrado");
    }

    // Verificar unicidad de username
    if (username && username.trim() !== user.username) {
      const existente = await userRepository.findOne({ where: { username: username.trim() } });
      if (existente && existente.id !== user.id) {
        return handleErrorClient(res, 409, "El nombre de usuario ya está en uso");
      }
      user.username = username.trim();
    }

    // Verificar unicidad de email
    if (email && email.trim() !== user.email) {
      const existenteEmail = await userRepository.findOne({ where: { email: email.trim() } });
      if (existenteEmail && existenteEmail.id !== user.id) {
        return handleErrorClient(res, 409, "El correo electrónico ya está en uso");
      }
      user.email = email.trim();
    }

    // Actualizar contraseña si se envió
    if (password && typeof password === "string" && password.trim() !== "") {
      user.password = await encryptPassword(password.trim());
    }

    const updated = await userRepository.save(user);

    const accessToken = jwt.sign(
      {
        id: updated.id,
        carreraId: updated.carreraId,
        username: updated.username,
        email: updated.email,
        role: updated.role,
        rol: updated.role,
      },
      SESSION_SECRET,
      { expiresIn: "1d" }
    );

    const formattedUser = {
      id: updated.id,
      username: updated.username,
      email: updated.email,
      rut: updated.rut,
      role: updated.role,
      carrera: updated.carreras
        ? {
            id_carrera: updated.carreras.id_carrera,
            nombre_carrera: updated.carreras.nombre_carrera,
            sigla: updated.carreras.sigla,
          }
        : null,
      accessToken,
    };

    return handleSuccess(res, 200, "Perfil actualizado con éxito", formattedUser);
  } catch (error: any) {
    console.error("Error en user.controller -> updateProfile(): ", error);
    return handleErrorServer(res, 500, "Error interno del servidor", error.message);
  }
}

export async function getUserStats(req: Request, res: Response): Promise<any> {
  try {
    const userRepository = AppDataSource.getRepository(User as any);
    const usuariosCreados = await userRepository.count();
    const usuarios = await userRepository.count({ where: { role: "usuario" }, relations: { carreras: true } });
    const admninistradores = await userRepository.count({ where: { role: "administrador" } });

    return res.status(200).json({
      usuariosCreados: Number(usuariosCreados || 0),
      usuarios: Number(usuarios || 0),
      admninistradores: Number(admninistradores || 0),
    });
  } catch (error: any) {
    console.error("Error en user.controller.ts -> getUserStats(): ", error);
    return res.status(200).json({
      usuariosCreados: 0,
      usuarios: 0,
      admninistradores: 0,
    });
  }
}

export async function enviarCorreoRegistro(req: Request, res: Response): Promise<any> {
  try {
    const { id } = req.params;
 
    const validateId = idValidation.validate({ id });
    if (validateId.error) {
      return handleErrorClient(res, 400, validateId.error.message);
    }
 
    const user = await getUserSer(Number(id));
    if (!user) {
      return handleErrorClient(res, 404, "Usuario no encontrado");
    }
 
    // Un jefe de carrera solo puede notificar a usuarios de su propia carrera
    const userRole = req.user?.role || req.user?.rol;
    if (userRole === "jefe de carrera") {
      let userCarreraId = req.user?.carreraId;
      if (!userCarreraId && req.user?.id) {
        const userRepo = AppDataSource.getRepository(User as any);
        const u = await userRepo.findOne({ where: { id: req.user.id } });
        userCarreraId = u?.carreraId;
      }
      if (!userCarreraId || Number(user.carreraId) !== Number(userCarreraId)) {
        return handleErrorClient(res, 403, "Solo puede notificar a usuarios de su respectiva carrera");
      }
    }
 
    const { data, error } = await enviarCorreoRegistroSer(Number(id));
    if (error || !data) {
      return handleErrorServer(res, 500, error || "No se pudo enviar el correo");
    }
 
    return handleSuccess(res, 200, "Correo enviado exitosamente", data);
  } catch (error: any) {
    console.error("Error en user.controller.ts -> enviarCorreoRegistro(): ", error);
    return handleErrorServer(res, 500, "Error interno del servidor", error.message);
  }
}