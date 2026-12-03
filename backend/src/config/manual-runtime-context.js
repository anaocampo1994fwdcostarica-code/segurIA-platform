let wrapperAuthorized = false;
let databaseIdentityVerified = false;

function authorizeManualWrapper() {
  wrapperAuthorized = true;
}

function markManualDatabaseIdentityVerified() {
  databaseIdentityVerified = true;
}

function isManualCaptureRuntimeAuthorized() {
  return wrapperAuthorized && databaseIdentityVerified;
}

function isManualWrapperAuthorized() {
  return wrapperAuthorized;
}

function resetManualRuntimeContext() {
  wrapperAuthorized = false;
  databaseIdentityVerified = false;
}

module.exports = {
  authorizeManualWrapper,
  isManualCaptureRuntimeAuthorized,
  isManualWrapperAuthorized,
  markManualDatabaseIdentityVerified,
  resetManualRuntimeContext,
};
