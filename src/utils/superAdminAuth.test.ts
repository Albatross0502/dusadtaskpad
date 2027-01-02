import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSuperAdminUserFromFirebase,
  isAuthorizedSuperAdminGmail,
  SUPER_ADMIN_GMAIL,
} from '../lib/firebase/superAdminAuth';

test('Super Admin Gmail sign-in strictly allows only verified hardikgautam.2002@gmail.com', () => {
  assert.equal(SUPER_ADMIN_GMAIL, 'hardikgautam.2002@gmail.com');

  // Exact verified owner allowed
  const ok = isAuthorizedSuperAdminGmail('HardikGautam.2002@gmail.com ', true);
  assert.equal(ok.allowed, true);
  assert.equal(ok.normalizedEmail, 'hardikgautam.2002@gmail.com');

  // Non-gmail.com rejected
  const corp = isAuthorizedSuperAdminGmail('hardikgautam.2002@company.com', true);
  assert.equal(corp.allowed, false);
  assert.match(corp.reason ?? '', /@gmail\.com/i);

  // Other @gmail.com account rejected
  const other = isAuthorizedSuperAdminGmail('otherperson@gmail.com', true);
  assert.equal(other.allowed, false);
  assert.match(other.reason ?? '', /Access denied/i);

  // Unverified owner rejected
  const unverified = isAuthorizedSuperAdminGmail('hardikgautam.2002@gmail.com', false);
  assert.equal(unverified.allowed, false);
  assert.match(unverified.reason ?? '', /verified/i);

  // Missing email rejected
  assert.equal(isAuthorizedSuperAdminGmail('', true).allowed, false);

  // Profile builder creates full Super Admin workspace user with no stored password
  const user = buildSuperAdminUserFromFirebase({
    email: 'hardikgautam.2002@gmail.com',
    displayName: 'Hardik Gautam',
  });
  assert.equal(user.role, 'super_admin');
  assert.equal(user.email, 'hardikgautam.2002@gmail.com');
  assert.equal(user.password, '');
  assert.equal(user.name, 'Hardik Gautam');
});
