// Responde 404 cuando ninguna ruta coincide. Se registra después de todas las rutas.
function notFound(req, res) {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Ruta no encontrada' });
}

module.exports = notFound;
