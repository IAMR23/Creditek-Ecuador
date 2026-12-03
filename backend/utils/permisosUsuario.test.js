const {
  tienePermisoUsuario,
  tieneAccesoGlobalLogistica,
} = require("./permisosUsuario");

describe("permisos directos del usuario", () => {
  test("normaliza mayusculas y tildes", () => {
    const req = { user: { permisos: ["Administración"] } };

    expect(tienePermisoUsuario(req, "administracion")).toBe(true);
  });

  test("Logistica da alcance global sin depender de agenciaId", () => {
    const req = {
      user: { agenciaId: 1, permisos: ["Logistica"] },
    };

    expect(tieneAccesoGlobalLogistica(req)).toBe(true);
  });

  test("un usuario sin Logistica conserva el alcance restringido", () => {
    const req = {
      user: { agenciaId: 1, permisos: ["Ventas"] },
    };

    expect(tieneAccesoGlobalLogistica(req)).toBe(false);
  });
});
