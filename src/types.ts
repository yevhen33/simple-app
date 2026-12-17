export interface UserPreview {
  _id: string;
  name: string;
  photo: string;
}

export interface User extends UserPreview {
  login: string;
  /** False until the emailed link is opened; older servers leave it out. */
  emailVerified?: boolean;
  gender: string;
  date: string;
  created: string;
}

/** What the client keeps in memory about the signed-in user, loaded from /api/me. */
export type CurrentUser = Pick<User, '_id' | 'login' | 'name' | 'photo' | 'emailVerified'>;

export interface Post {
  _id: string;
  title: string;
  description: string;
  imageSrc: string;
  created: string;
  user: string;
  likes: string[];
}

export interface FeedPost extends Omit<Post, 'user'> {
  user: Pick<UserPreview, '_id' | 'name'>;
}

export interface PostWithAuthor extends Omit<Post, 'user'> {
  user: UserPreview;
}

export interface PostWithLikes extends Omit<Post, 'likes'> {
  likes: UserPreview[];
}

export interface Comment {
  _id: string;
  content: string;
  author: string;
  post: string;
  created: string;
  likes: string[];
  /** Set only on replies: the id of the top-level comment being answered. */
  parentId?: string;
}

export interface CommentWithAuthor extends Omit<Comment, 'author'> {
  author: UserPreview;
}

export interface CommentWithLikes extends Omit<Comment, 'likes'> {
  likes: UserPreview[];
}

export type PostFilter = 'myPosts' | 'newPosts' | 'oldPosts';
