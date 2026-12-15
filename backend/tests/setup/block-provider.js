// Barrera de las pruebas: ningún test puede contactar al proveedor de IA, aunque olvide simular
// `fetch` o Jest restaure sus espías entre casos. Va por debajo de cualquier espía.
const realFetch = global.fetch;

global.fetch = async (input, ...rest) => {
  const url = String(input?.url ?? input);
  if (/deepseek/i.test(url)) throw new Error('Pruebas: llamada al proveedor de IA bloqueada');
  return realFetch(input, ...rest);
};
