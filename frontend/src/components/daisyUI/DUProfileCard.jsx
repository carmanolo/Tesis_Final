import { useState } from "react";
import cookies from "js-cookie";
import axios from "../../services/root.service.js";
import profilePic from "@assets/profilePic.jpg";
import college from "@assets/college.jpg";
import { AiFillStar } from "react-icons/ai";
import { FaUserShield, FaUserTie, FaGraduationCap, FaEdit, FaCheck, FaTimes, FaUser, FaEnvelope, FaLock } from "react-icons/fa";
import { updateProfileService } from "../../services/user.service.js";
import { fireDynamicSwal } from "../../hooks/utils/dynamicSwal.jsx";

function actualizarSesionLocal(res, camposActualizados = {}) {
  try {
    const newToken = res?.data?.accessToken;
    if (newToken) {
      cookies.set("jwt-auth", newToken, { path: "/" });
      axios.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;
    }
    const storedUser = JSON.parse(sessionStorage.getItem("usuario") || "{}");
    if (storedUser) {
      Object.assign(storedUser, camposActualizados);
      sessionStorage.setItem("usuario", JSON.stringify(storedUser));
    }
  } catch (e) {
    console.error(e);
  }
}

export const DUProfileCard = ({ user, onProfileUpdated }) => {
  const roleLower = String(user?.role || "").trim().toLowerCase();
  const esVocal = roleLower.includes("vocal");
  const esAdmin = roleLower === "administrador" || roleLower === "admin";
  const nombreCarrera = user?.carrera?.nombre_carrera || (user?.carrera?.sigla ? `Carrera (${user.carrera.sigla})` : "");

  // Edición de username
  const [editandoUsername, setEditandoUsername] = useState(false);
  const [tempUsername, setTempUsername] = useState("");
  const [guardandoUsername, setGuardandoUsername] = useState(false);

  // Edición de email (solo admin)
  const [editandoEmail, setEditandoEmail] = useState(false);
  const [tempEmail, setTempEmail] = useState("");
  const [guardandoEmail, setGuardandoEmail] = useState(false);

  // Edición de password (solo admin)
  const [editandoPassword, setEditandoPassword] = useState(false);
  const [tempPassword, setTempPassword] = useState("");
  const [tempPasswordConfirm, setTempPasswordConfirm] = useState("");
  const [guardandoPassword, setGuardandoPassword] = useState(false);

  const handleIniciarEdicionUsername = () => {
    setTempUsername(user?.username || "");
    setEditandoUsername(true);
  };

  const handleGuardarUsername = async () => {
    const nuevoUsername = tempUsername.trim();
    if (!nuevoUsername) {
      fireDynamicSwal(400, "Nombre requerido", "El nombre de usuario no puede estar vacío");
      return;
    }
    if (nuevoUsername.length < 3) {
      fireDynamicSwal(400, "Nombre muy corto", "El nombre de usuario debe tener al menos 3 caracteres");
      return;
    }
    if (nuevoUsername === user?.username) {
      setEditandoUsername(false);
      return;
    }

    try {
      setGuardandoUsername(true);
      const res = await updateProfileService({ username: nuevoUsername });

      actualizarSesionLocal(res, { username: nuevoUsername });

      fireDynamicSwal(200, "Éxito", res?.message || "Nombre de usuario actualizado");
      setEditandoUsername(false);
      if (typeof onProfileUpdated === "function") await onProfileUpdated();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Error al actualizar nombre de usuario";
      fireDynamicSwal(err?.response?.status || 400, "Error", msg);
    } finally {
      setGuardandoUsername(false);
    }
  };

  const handleGuardarEmail = async () => {
    const nuevoEmail = tempEmail.trim();
    if (!nuevoEmail) {
      fireDynamicSwal(400, "Correo requerido", "El correo no puede estar vacío");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevoEmail)) {
      fireDynamicSwal(400, "Correo inválido", "Ingresa un correo electrónico válido");
      return;
    }
    if (nuevoEmail === user?.email) {
      setEditandoEmail(false);
      return;
    }
    try {
      setGuardandoEmail(true);
      const res = await updateProfileService({ email: nuevoEmail });

      actualizarSesionLocal(res, { email: nuevoEmail });

      fireDynamicSwal(200, "Éxito", res?.message || "Correo actualizado");
      setEditandoEmail(false);
      if (typeof onProfileUpdated === "function") await onProfileUpdated();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Error al actualizar correo";
      fireDynamicSwal(err?.response?.status || 400, "Error", msg);
    } finally {
      setGuardandoEmail(false);
    }
  };

  const handleGuardarPassword = async () => {
    const pwd = tempPassword.trim();
    if (!pwd) {
      fireDynamicSwal(400, "Contraseña requerida", "La contraseña no puede estar vacía");
      return;
    }
    if (pwd.length < 3) {
      fireDynamicSwal(400, "Contraseña muy corta", "Debe tener al menos 3 caracteres");
      return;
    }
    if (pwd !== tempPasswordConfirm.trim()) {
      fireDynamicSwal(400, "No coinciden", "Las contraseñas no coinciden");
      return;
    }
    try {
      setGuardandoPassword(true);
      const res = await updateProfileService({ password: pwd });
      fireDynamicSwal(200, "Éxito", res?.message || "Contraseña actualizada");
      setEditandoPassword(false);
      setTempPassword("");
      setTempPasswordConfirm("");
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Error al actualizar contraseña";
      fireDynamicSwal(err?.response?.status || 400, "Error", msg);
    } finally {
      setGuardandoPassword(false);
    }
  };

  // Clave única por usuario en localStorage (NO se envía ni registra en el backend)
  const storageKey = `vocalia_desc_${user?.id || user?.rut || user?.email || "vocal"}`;
  const [vocalia, setVocalia] = useState(() => {
    return localStorage.getItem(storageKey) || "";
  });
  const [editando, setEditando] = useState(false);
  const [tempVocalia, setTempVocalia] = useState("");

  const handleGuardarVocalia = () => {
    const val = tempVocalia.trim();
    if (val) {
      localStorage.setItem(storageKey, val);
      setVocalia(val);
    } else {
      localStorage.removeItem(storageKey);
      setVocalia("");
    }
    setEditando(false);
  };

  // Función para determinar la etiqueta institucional correcta según el rol del usuario
  const getEtiquetaInstitucional = () => {
    if (roleLower === "administrador") {
      return {
        texto: "ADMINISTRACIÓN UBB",
        icono: <FaUserShield className="mr-2" />,
        badgeClass: "badge-error text-white",
      };
    }
    if (roleLower === "jefe de carrera") {
      return {
        texto: "JEFE DE CARRERA UBB",
        icono: <FaUserTie className="mr-2" />,
        badgeClass: "badge-accent text-white",
      };
    }
    if (String(user?.email || "").includes("@ubiobio.cl")) {
      return {
        texto: "DOCENTE UBB",
        icono: <FaUserTie className="mr-2" />,
        badgeClass: "badge-primary text-white",
      };
    }
    return {
      texto: "ESTUDIANTE UBB",
      icono: <FaGraduationCap className="mr-2" />,
      badgeClass: "badge-primary text-white",
    };
  };

  const etiqueta = getEtiquetaInstitucional();

  return (
    <div>
        <div className="h-32 rounded-2xl" style={{backgroundImage: "url(" + college + ")", backgroundSize: "cover"}}>
        </div>
        <div className="avatar avatar-online -mt-16">
            <div className="w-24 h-24 rounded-full border-base-100 border-4">
                <img src={profilePic} alt="Foto de perfil" />
            </div>
        </div>

        <div className="flex-row flex flex-wrap gap-2 align-middle items-center mt-2">
            {!editandoUsername ? (
                <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-bold">{user.username}</h2>
                    <button
                        type="button"
                        className="btn btn-ghost btn-circle btn-xs text-base-content/60 hover:text-primary"
                        onClick={handleIniciarEdicionUsername}
                        title="Editar nombre de usuario"
                        aria-label="Editar nombre de usuario"
                    >
                        <FaEdit />
                    </button>
                </div>
            ) : (
                <div className="flex items-center gap-2">
                    <input
                        type="text"
                        className="input input-bordered input-sm font-bold text-lg max-w-xs"
                        value={tempUsername}
                        onChange={(e) => setTempUsername(e.target.value)}
                        placeholder="Nombre de usuario"
                        autoFocus
                        disabled={guardandoUsername}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") handleGuardarUsername();
                            if (e.key === "Escape") setEditandoUsername(false);
                        }}
                    />
                    <button
                        type="button"
                        className="btn btn-success btn-xs text-white"
                        onClick={handleGuardarUsername}
                        disabled={guardandoUsername}
                        title="Guardar nombre de usuario"
                    >
                        <FaCheck />
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => setEditandoUsername(false)}
                        disabled={guardandoUsername}
                        title="Cancelar"
                    >
                        <FaTimes />
                    </button>
                </div>
            )}
            
            {/* Rol institucional */}
            <div className="badge badge-secondary font-semibold">
                <div className="flex flex-row align-middle items-center">
                    <span><AiFillStar className="mr-2"/></span>
                    <span>{String(user.role).toUpperCase()}</span>
                </div>
            </div>

            {/* Vocalía en su propia etiqueta junto al rol */}
            {esVocal && vocalia && (
                <div className="badge badge-secondary badge-outline font-semibold gap-1">
                    <span>{vocalia}</span>
                </div>
            )}

            <div className={`badge ${etiqueta.badgeClass}`}>
                <div className="flex flex-row align-middle items-center">
                    <span>{etiqueta.icono}</span>
                    <span>{etiqueta.texto}</span>
                </div>
            </div>

            {/* Carrera del usuario (no se muestra para administradores) */}
            {!esAdmin && nombreCarrera && (
                <div className="badge badge-outline border-primary/40 text-primary font-medium">
                    <div className="flex flex-row align-middle items-center">
                        <FaGraduationCap className="mr-1.5" />
                        <span>{nombreCarrera}</span>
                    </div>
                </div>
            )}

            {/* Botón para editar descripción en caso de ser vocal */}
            {esVocal && !editando && (
                <button
                    className="btn btn-xs btn-outline btn-secondary gap-1"
                    onClick={() => {
                        setTempVocalia(vocalia);
                        setEditando(true);
                    }}
                    title="Editar descripción de tu vocalía"
                >
                    <FaEdit />
                    {vocalia ? "Editar vocalía" : "Añadir vocalía"}
                </button>
            )}
        </div>

        <p className="text-sm text-base-content/70 mt-1">
            {"@" + String(user.email).split("@")[0]}
        </p>

        {/* Panel para editar la vocalía exclusivo para vocales (almacenado solo en el frontend) */}
        {esVocal && editando && (
            <div className="mt-4 p-4 rounded-xl border border-secondary/30 bg-base-100 shadow-sm max-w-md">
                <h4 className="font-semibold text-sm text-base-content mb-1 flex items-center gap-1.5">
                    <FaEdit className="text-secondary" />
                    Descripción de tu Vocalía
                </h4>
                <p className="text-xs text-base-content/60 mb-3">
                    Ingresa el área o labor específica de tu vocalía (ej: Deportes, Comunicaciones, Asuntos Estudiantiles).
                </p>
                <div className="space-y-3">
                    <input
                        type="text"
                        maxLength={50}
                        className="input input-bordered input-sm w-full"
                        placeholder="Ej: Vocalía de Deportes"
                        value={tempVocalia}
                        onChange={(e) => setTempVocalia(e.target.value)}
                        autoFocus
                    />
                    <div className="flex items-center justify-end gap-2">
                        <button
                            type="button"
                            className="btn btn-ghost btn-xs gap-1"
                            onClick={() => setEditando(false)}
                        >
                            <FaTimes /> Cancelar
                        </button>
                        <button
                            type="button"
                            className="btn btn-secondary btn-xs text-white gap-1"
                            onClick={handleGuardarVocalia}
                        >
                            <FaCheck /> Guardar
                        </button>
                    </div>
                </div>
            </div>
        )}

        {/* Panel de edición de datos para administrador */}
        {esAdmin && (
            <div className="mt-5 space-y-3 max-w-md">
                <h4 className="font-semibold text-sm text-base-content flex items-center gap-1.5">
                    <FaUserShield className="text-error" />
                    Datos de acceso
                </h4>

                {/* Email */}
                <div className="border border-base-content/15 rounded-xl px-4 py-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm text-base-content/70 min-w-0">
                            <FaEnvelope className="shrink-0" />
                            {!editandoEmail ? (
                                <span className="truncate">{user?.email}</span>
                            ) : (
                                <input
                                    type="email"
                                    className="input input-bordered input-sm w-full max-w-xs"
                                    value={tempEmail}
                                    onChange={(e) => setTempEmail(e.target.value)}
                                    placeholder="nuevo@correo.cl"
                                    autoFocus
                                    disabled={guardandoEmail}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") handleGuardarEmail();
                                        if (e.key === "Escape") setEditandoEmail(false);
                                    }}
                                />
                            )}
                        </div>
                        <div className="flex items-center gap-1 ml-2 shrink-0">
                            {!editandoEmail ? (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-xs"
                                    onClick={() => { setTempEmail(user?.email || ""); setEditandoEmail(true); }}
                                    title="Editar correo"
                                >
                                    <FaEdit />
                                </button>
                            ) : (
                                <>
                                    <button type="button" className="btn btn-success btn-xs text-white" onClick={handleGuardarEmail} disabled={guardandoEmail}><FaCheck /></button>
                                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => setEditandoEmail(false)} disabled={guardandoEmail}><FaTimes /></button>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* Contraseña */}
                <div className="border border-base-content/15 rounded-xl px-4 py-3">
                    <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2 text-sm text-base-content/70">
                            <FaLock className="shrink-0" />
                            <span>Contraseña</span>
                        </div>
                        {!editandoPassword && (
                            <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() => { setTempPassword(""); setTempPasswordConfirm(""); setEditandoPassword(true); }}
                                title="Cambiar contraseña"
                            >
                                <FaEdit />
                            </button>
                        )}
                    </div>
                    {editandoPassword && (
                        <div className="mt-2 space-y-2">
                            <input
                                type="password"
                                className="input input-bordered input-sm w-full"
                                placeholder="Nueva contraseña"
                                value={tempPassword}
                                onChange={(e) => setTempPassword(e.target.value)}
                                disabled={guardandoPassword}
                                autoFocus
                            />
                            <input
                                type="password"
                                className="input input-bordered input-sm w-full"
                                placeholder="Confirmar contraseña"
                                value={tempPasswordConfirm}
                                onChange={(e) => setTempPasswordConfirm(e.target.value)}
                                disabled={guardandoPassword}
                                onKeyDown={(e) => { if (e.key === "Enter") handleGuardarPassword(); }}
                            />
                            <div className="flex justify-end gap-2">
                                <button type="button" className="btn btn-ghost btn-xs gap-1" onClick={() => setEditandoPassword(false)} disabled={guardandoPassword}><FaTimes /> Cancelar</button>
                                <button type="button" className="btn btn-error btn-xs text-white gap-1" onClick={handleGuardarPassword} disabled={guardandoPassword}><FaCheck /> Guardar</button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        )}
    </div>
  );
};

export default DUProfileCard;
