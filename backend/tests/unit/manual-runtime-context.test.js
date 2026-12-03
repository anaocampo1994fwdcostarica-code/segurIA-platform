const context = require('../../src/config/manual-runtime-context');

test('el contexto manual requiere wrapper e identidad verificada', () => {
  context.resetManualRuntimeContext();
  expect(context.isManualCaptureRuntimeAuthorized()).toBe(false);
  context.authorizeManualWrapper();
  expect(context.isManualCaptureRuntimeAuthorized()).toBe(false);
  context.markManualDatabaseIdentityVerified();
  expect(context.isManualCaptureRuntimeAuthorized()).toBe(true);
  context.resetManualRuntimeContext();
  expect(context.isManualWrapperAuthorized()).toBe(false);
});
