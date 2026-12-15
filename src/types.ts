export interface UserPreview {
  _id: string;
  name: string;
  foto: string;
}

export interface User extends UserPreview {
  login: string;
  gender: string;
  date: string;
  created: string;
}

/** What the app keeps in localStorage about the signed-in user (never the password). */
export type CurrentUser = Pick<User, '_id' | 'login' | 'name' | 'foto'>;

export interface Post {
  _id: string;
  titlePost: string;
  descriptionPost: string;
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
  commentID?: string;
}

export interface CommentWithAuthor extends Omit<Comment, 'author'> {
  author: UserPreview;
}

export interface CommentWithLikes extends Omit<Comment, 'likes'> {
  likes: UserPreview[];
}

export type PostFilter = 'myPosts' | 'newPosts' | 'oldPosts';
