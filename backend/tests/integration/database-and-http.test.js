const request = require('supertest');
const app = require('../../src/app');
const sequelize = require('../../src/database/connection');
const { IDENTITY_SQL, checkTestIdentity } = require('../../src/config/environment-guard');

describe('integración de seguria_test', () => {
  afterAll(async () => {
    await sequelize.close();
  });

  test('la conexión efectiva pertenece al usuario de aplicación de pruebas', async () => {
    const [rows] = await sequelize.query(IDENTITY_SQL);
    expect(checkTestIdentity(rows[0], 'app')).toEqual([]);
  });

  test('la migración y el seeder dejan datos sintéticos disponibles', async () => {
    const [rows] = await sequelize.query('SELECT name, legal_id FROM public.organizations WHERE legal_id = :legalId', {
      replacements: { legalId: 'DEMO-0001' },
    });
    expect(rows).toEqual([{ name: 'Aseguradora Demo S.A.', legal_id: 'DEMO-0001' }]);
  });

  test('la aplicación no puede leer el esquema de metadatos', async () => {
    await expect(sequelize.query('SELECT 1 FROM seguria_meta."SequelizeMeta"')).rejects.toMatchObject({
      original: expect.objectContaining({ code: '42501' }),
    });
  });

  test('health responde sin depender de PostgreSQL', async () => {
    await request(app).get('/api/health').expect(200, { status: 'ok' });
  });

  test('ready confirma PostgreSQL disponible', async () => {
    await request(app).get('/api/ready').expect(200, { status: 'ready', database: 'ok' });
  });

  test('rechaza cuerpos JSON con Content-Type no permitido', async () => {
    await request(app).post('/api/health').set('Content-Type', 'text/plain').send('{}').expect(415);
  });
});
