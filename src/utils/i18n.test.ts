import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { APP_NAVIGATION } from '../constants/navigation.ts';
import { DEMO_USERS } from '../constants/demoUsers.ts';
import {
  collectLeafKeys,
  getDictionaryForLocale,
  getNavGroupLabel,
  getNavItemLabel,
  getRoleLabel,
  normalizeLanguageCode,
  translate,
  translateLoginError,
} from './i18n.ts';
import { searchNavigation } from './navigation.ts';

describe('i18n foundation', () => {
  it('defaults unknown values to English and accepts hi', () => {
    assert.equal(normalizeLanguageCode('hi'), 'hi');
    assert.equal(normalizeLanguageCode('en'), 'en');
    assert.equal(normalizeLanguageCode(null), 'en');
    assert.equal(normalizeLanguageCode('fr'), 'en');
  });

  it('translates static keys and interpolates variables', () => {
    assert.equal(translate('en', 'login.signIn'), 'Sign In');
    assert.equal(translate('hi', 'login.signIn'), 'लॉगिन करें');
    assert.equal(
      translate('en', 'login.passwordChip', { password: 'demo123' }),
      'Password: demo123'
    );
    assert.equal(
      translate('hi', 'login.passwordChip', { password: 'demo123' }),
      'पासवर्ड: demo123'
    );
    assert.equal(
      translate('hi', 'shell.demoRoleLabel', { role: 'डायरेक्टर (Director)' }),
      'डेमो रोल: डायरेक्टर (Director)'
    );
  });

  it('falls back safely to English or raw key when a key is missing', () => {
    assert.equal(translate('hi', 'does.not.exist'), 'does.not.exist');
    assert.equal(translate('en', 'does.not.exist'), 'does.not.exist');
  });

  it('maintains 100% key parity between en.json and hi.json', () => {
    const enKeys = collectLeafKeys(getDictionaryForLocale('en')).sort();
    const hiKeys = collectLeafKeys(getDictionaryForLocale('hi')).sort();
    assert.deepEqual(hiKeys, enKeys);
  });

  it('covers all 13 navigation groups and all 51 navigation items in both EN and HI', () => {
    assert.equal(APP_NAVIGATION.length, 13);
    let itemCount = 0;

    for (const group of APP_NAVIGATION) {
      assert.ok(translate('en', `navGroups.${group.id}`) !== `navGroups.${group.id}`, `Missing EN group: ${group.id}`);
      assert.ok(translate('hi', `navGroups.${group.id}`) !== `navGroups.${group.id}`, `Missing HI group: ${group.id}`);
      assert.equal(getNavGroupLabel('en', group), group.label);
      assert.ok(getNavGroupLabel('hi', group).length > 0);

      for (const item of group.items) {
        itemCount += 1;
        assert.ok(translate('en', `navItems.${item.id}`) !== `navItems.${item.id}`, `Missing EN item: ${item.id}`);
        assert.ok(translate('hi', `navItems.${item.id}`) !== `navItems.${item.id}`, `Missing HI item: ${item.id}`);
        assert.equal(getNavItemLabel('en', item), item.label);
        assert.ok(getNavItemLabel('hi', item).length > 0);
      }
    }

    assert.equal(itemCount, 51);
  });

  it('covers all 6 demo roles and login validation errors in both EN and HI', () => {
    for (const user of DEMO_USERS) {
      assert.equal(getRoleLabel('en', user.role, user.roleLabel), user.roleLabel);
      assert.ok(getRoleLabel('hi', user.role, user.roleLabel).length > 0);
    }

    assert.equal(
      translateLoginError('hi', 'Email or account ID is required.'),
      'ईमेल या अकाउंट ID डालना ज़रूरी है।'
    );
    assert.equal(
      translateLoginError('en', 'Password is required.'),
      'Password is required.'
    );
  });

  it('supports Hindi navigation search when extraSearchText is provided', () => {
    const matches = searchNavigation(APP_NAVIGATION, 'सेटिंग्स', (group, item) =>
      `${getNavGroupLabel('hi', group)} ${getNavItemLabel('hi', item)}`
    );
    assert.ok(matches.some((m) => m.item.id === 'admin-settings'));
  });
});
