# Auditoría de seguridad y privacidad

La arquitectura distingue asegurado, gestor de aseguradora y administrador; exige
aislamiento organizacional, `AccessContext`, respuestas 404 para recursos ajenos y
separación institucional/privada. ADR 0014 y las pruebas de `seguria_test` verifican
la identidad efectiva de la base y la protección de `seguria_meta`.

La revisión no es certificación legal de la Ley 8968. El backend funcional de roles,
autorización por propietario, auditoría de accesos y módulos privados todavía no
está implementado en esta fase.

**AUD-004 — Alto —** La matriz de permisos está documentada, pero la evidencia de
implementación endpoint por endpoint corresponde a fases posteriores. Resolver
antes de exponer datos personales o iniciar módulos privados.

**AUD-005 — Informativo —** Los mockups contienen texto de demostración con nombres
y escenarios; deben tratarse como datos sintéticos y no como datos reales.
