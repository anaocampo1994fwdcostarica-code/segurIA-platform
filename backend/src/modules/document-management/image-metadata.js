const AppError = require('../../shared/errors/AppError');

const MAX_DIMENSION = 12_000;
const MAX_PIXELS = 16_000_000;
const invalid = () =>
  new AppError(400, 'INVALID_IMAGE_CONTENT', 'La imagen no es válida o supera los límites permitidos');

function validateDimensions(width, height) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION ||
    width * height > MAX_PIXELS
  )
    throw invalid();
  return { width, height };
}

// El decodificador usa el ÚLTIMO IHDR que encuentre: uno repetido saltaría el límite de píxeles.
function assertSingleHeader(buffer) {
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    // latin1 conserva el bit alto: con 'ascii', un tipo falsificado se leería como IEND.
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    if (type === 'IEND') return;
    if (type === 'acTL' || (type === 'IHDR' && offset !== 8)) throw invalid();
    offset += 12 + buffer.readUInt32BE(offset);
  }
  throw invalid();
}

function png(buffer) {
  if (
    buffer.length < 24 ||
    !buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    buffer.toString('ascii', 12, 16) !== 'IHDR'
  )
    throw invalid();
  const dimensions = validateDimensions(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
  assertSingleHeader(buffer);
  return { ...dimensions, orientation: 1 };
}

function jpeg(buffer) {
  if (buffer.length < 12 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) throw invalid();
  let width;
  let height;
  let orientation = 1;
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) throw invalid();
    while (buffer[offset] === 0xff) offset += 1;
    const marker = buffer[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if ([0xd8, 0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7].includes(marker)) continue;
    if (offset + 2 > buffer.length) throw invalid();
    const length = buffer.readUInt16BE(offset);
    const start = offset + 2;
    const end = offset + length;
    if (length < 2 || end > buffer.length) throw invalid();

    if (marker === 0xe1 && end - start >= 14 && buffer.toString('ascii', start, start + 6) === 'Exif\0\0') {
      const tiff = start + 6;
      const little = buffer.toString('ascii', tiff, tiff + 2) === 'II';
      const read16 = (at) => (little ? buffer.readUInt16LE(at) : buffer.readUInt16BE(at));
      const read32 = (at) => (little ? buffer.readUInt32LE(at) : buffer.readUInt32BE(at));
      if ((little || buffer.toString('ascii', tiff, tiff + 2) === 'MM') && read16(tiff + 2) === 42) {
        const directory = tiff + read32(tiff + 4);
        if (directory + 2 <= end) {
          const count = Math.min(read16(directory), 256);
          for (let index = 0; index < count; index += 1) {
            const entry = directory + 2 + index * 12;
            if (entry + 12 > end) break;
            if (read16(entry) === 0x0112) {
              const candidate = read16(entry + 8);
              if (candidate >= 1 && candidate <= 8) orientation = candidate;
              break;
            }
          }
        }
      }
    }

    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (length < 7) throw invalid();
      height = buffer.readUInt16BE(start + 1);
      width = buffer.readUInt16BE(start + 3);
    }
    offset = end;
  }
  return { ...validateDimensions(width, height), orientation };
}

function inspectImage(buffer, mimeType) {
  return mimeType === 'image/png'
    ? png(buffer)
    : mimeType === 'image/jpeg'
      ? jpeg(buffer)
      : (() => {
          throw invalid();
        })();
}

module.exports = { MAX_DIMENSION, MAX_PIXELS, inspectImage };
