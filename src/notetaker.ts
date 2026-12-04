import type { User } from './types';
import { t } from './i18n';

/** What someone's notetaker is called when it joins: their own name for it, or "<first name>'s Notetaker". Each person has their own. */
export const notetakerNameFor = (u?: Pick<User, 'name' | 'notetakerName'>) => u?.notetakerName?.trim() || t('{name}’s Notetaker', { name: u?.name.split(' ')[0] || 'sprint2go' });
