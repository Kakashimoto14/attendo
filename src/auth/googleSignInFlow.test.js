import assert from 'node:assert/strict';
import test from 'node:test';
import { createGoogleSignInFlow } from './googleSignInFlow.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createFirebasePopupMock() {
  let activePopup = null;
  let callCount = 0;
  let openPopupCount = 0;
  let maxOpenPopupCount = 0;

  return {
    signIn() {
      callCount += 1;
      const attempt = deferred();
      activePopup = {
        ...attempt,
        isOpen: true
      };
      openPopupCount += 1;
      maxOpenPopupCount = Math.max(maxOpenPopupCount, openPopupCount);
      return attempt.promise;
    },
    closePopupWithX() {
      assert.ok(activePopup?.isOpen);
      activePopup.isOpen = false;
      openPopupCount -= 1;
      // Firebase leaves this promise pending until its popup-close poll runs.
    },
    rejectActive(error) {
      if (activePopup.isOpen) openPopupCount -= 1;
      activePopup.isOpen = false;
      const current = activePopup;
      activePopup = null;
      current.reject(error);
    },
    get callCount() {
      return callCount;
    },
    get maxOpenPopupCount() {
      return maxOpenPopupCount;
    }
  };
}

test('duplicate starts are ignored while the Google popup is pending', async () => {
  const firebase = createFirebasePopupMock();
  const pendingStates = [];
  const popupPendingStates = [];
  const errors = [];
  const flow = createGoogleSignInFlow({
    signIn: firebase.signIn,
    onSuccess: async () => assert.fail('A closed popup must not succeed.'),
    onError: error => errors.push(error),
    onPendingChange: pending => pendingStates.push(pending),
    onPopupPendingChange: pending => popupPendingStates.push(pending)
  });

  const firstRun = flow.start();
  firebase.closePopupWithX();
  assert.equal(flow.isPopupPending, true);

  await Promise.all([flow.start(), flow.start(), flow.start()]);
  assert.equal(firebase.callCount, 1, 'repeated clicks do not start more popups');
  assert.equal(firebase.maxOpenPopupCount, 1, 'only one Google popup can be active');
  assert.equal(flow.isPending, true, 'the original authentication attempt remains pending');

  firebase.rejectActive({ code: 'auth/popup-closed-by-user' });
  await firstRun;

  assert.deepEqual(errors, []);
  assert.deepEqual(pendingStates, [true, false]);
  assert.deepEqual(popupPendingStates, [true, false]);
  assert.equal(flow.isPending, false);
});

test('existing instructor profile initializes before navigating to dashboard', async () => {
  const profile = deferred();
  const profileStarted = deferred();
  const pendingStates = [];
  const popupPendingStates = [];
  const destinations = [];
  const existingCredential = { user: { uid: 'existing-instructor' } };
  let signInCount = 0;
  const flow = createGoogleSignInFlow({
    signIn: async () => {
      signInCount += 1;
      return existingCredential;
    },
    onSuccess: async ({ user }) => {
      assert.equal(user.uid, 'existing-instructor');
      profileStarted.resolve();
      const initializedProfile = await profile.promise;
      assert.equal(initializedProfile.uid, user.uid);
      destinations.push('dashboard.html');
    },
    onError: error => assert.fail(error),
    onPendingChange: pending => pendingStates.push(pending),
    onPopupPendingChange: pending => popupPendingStates.push(pending)
  });

  const attempt = flow.start();
  await profileStarted.promise;
  assert.equal(flow.isPending, true);
  assert.equal(flow.isPopupPending, false);
  assert.deepEqual(destinations, []);
  await flow.start();
  assert.equal(signInCount, 1, 'profile initialization cannot start another sign-in');

  profile.resolve({ uid: 'existing-instructor', role: 'instructor' });
  await attempt;

  assert.deepEqual(destinations, ['dashboard.html']);
  assert.deepEqual(pendingStates, [true, false]);
  assert.deepEqual(popupPendingStates, [true, false]);
  assert.equal(flow.isPending, false);
});

test('Google sign-in failures report an error and clear pending state', async () => {
  const error = { code: 'auth/network-request-failed' };
  const pendingStates = [];
  const errors = [];
  const flow = createGoogleSignInFlow({
    signIn: async () => { throw error; },
    onSuccess: async () => assert.fail('A failed sign-in must not succeed.'),
    onError: value => errors.push(value),
    onPendingChange: pending => pendingStates.push(pending)
  });

  await flow.start();

  assert.deepEqual(errors, [error]);
  assert.deepEqual(pendingStates, [true, false]);
  assert.equal(flow.isPending, false);
  assert.equal(flow.isPopupPending, false);
});

test('popup-close cancellation without a retry clears pending state', async () => {
  const pendingStates = [];
  const popupPendingStates = [];
  const errors = [];
  const flow = createGoogleSignInFlow({
    signIn: async () => { throw { code: 'auth/popup-closed-by-user' }; },
    onSuccess: async () => {},
    onError: error => errors.push(error),
    onPendingChange: pending => pendingStates.push(pending),
    onPopupPendingChange: pending => popupPendingStates.push(pending)
  });

  await flow.start();

  assert.deepEqual(pendingStates, [true, false]);
  assert.deepEqual(popupPendingStates, [true, false]);
  assert.deepEqual(errors, []);
  assert.equal(flow.isPending, false);
  assert.equal(flow.isPopupPending, false);
});
