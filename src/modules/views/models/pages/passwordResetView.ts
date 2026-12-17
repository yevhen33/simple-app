import { forgotPasswordPage, resetPasswordPage } from '../../templates/passwordResetPages.ts';
import { Base } from './baseView.ts';

export const forgotPassword = new Base(forgotPasswordPage);
export const resetPassword = new Base(resetPasswordPage);
