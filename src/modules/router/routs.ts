import { DataService } from '../services/dataService.ts';
import { editPost, userChange } from '../views/models/pages/changeView.ts';
import { chatPage } from '../views/models/pages/chatView.ts';
import { commentsFeel } from '../views/models/pages/commentFeelView.ts';
import { error, type View } from '../views/models/pages/baseView.ts';
import { photoFilter } from '../views/models/pages/imgFiltersView.ts';
import { confirmEmail } from '../views/models/pages/confirmEmailView.ts';
import { logInPage } from '../views/models/pages/loginView.ts';
import { forgotPassword, resetPassword } from '../views/models/pages/passwordResetView.ts';
import { userNewPost } from '../views/models/pages/newPostView.ts';
import { postFeed } from '../views/models/pages/postFeedView.ts';
import { profilePage } from '../views/models/pages/profileView.ts';
import { moderationPage } from '../views/models/pages/moderationView.ts';
import { notificationsPage } from '../views/models/pages/notificationsView.ts';
import { registerPage } from '../views/models/pages/registerView.ts';
import { allPage } from '../views/models/pages/userList.ts';
import { currentUserPage, indexPage } from '../views/models/pages/userView.ts';

export interface Route {
  template: View;
  accessCheck: () => boolean;
  title: string;
  description: string;
}

const pageTitle = 'App';
const anyone = () => true;
const signedIn = () => DataService.getCurrent() !== null;

const route = (
  template: View,
  accessCheck: () => boolean,
  name: string,
  description: string
): Route => ({
  template,
  accessCheck,
  title: `${name} | ${pageTitle}`,
  description
});

export const notFound = route(error, anyone, '404', '404');

export const routes = new Map<string, Route>([
  ['/', route(indexPage, signedIn, 'Home', 'Home page')],
  ['current', route(currentUserPage, signedIn, 'Current', 'Current user Page')],
  ['all', route(allPage, signedIn, 'All users', 'All users Page')],
  ['user', route(profilePage, signedIn, 'Profile', 'A user profile and their posts')],
  ['moderation', route(moderationPage, signedIn, 'Moderation', 'Reported posts and comments')],
  [
    'notifications',
    route(notificationsPage, signedIn, 'Notifications', 'Likes, comments and replies')
  ],
  ['login', route(logInPage, anyone, 'Log in', 'Log in Page')],
  ['register', route(registerPage, anyone, 'Register', 'Register Page')],
  ['forgot', route(forgotPassword, anyone, 'Forgot password', 'Ask for a password reset link')],
  ['reset', route(resetPassword, anyone, 'New password', 'Choose a new password')],
  ['confirm', route(confirmEmail, anyone, 'Confirm email', 'Confirm your email address')],
  ['change', route(userChange, signedIn, 'Change', 'Change Page')],
  ['feed', route(postFeed, signedIn, 'Feed', 'Post Feed Page')],
  ['post', route(userNewPost, signedIn, 'Add Post', 'New Post Page')],
  ['editpost', route(editPost, signedIn, 'Edit Post', 'Edit Post Page')],
  ['comments', route(commentsFeel, signedIn, 'Comments Post', 'Comments Post Page')],
  ['photofilter', route(photoFilter, signedIn, 'Add filter', 'Adding filters to photos Page')],
  ['chat', route(chatPage, signedIn, 'Online chat', 'Online chat with users Page')]
]);
