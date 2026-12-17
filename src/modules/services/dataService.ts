import type {
  Comment,
  CommentWithAuthor,
  CommentWithLikes,
  CurrentUser,
  FeedPost,
  Post,
  PostFilter,
  PostWithAuthor,
  PostWithLikes,
  AppNotification,
  Report,
  ReportTarget,
  User,
  UserPreview
} from '../../types.ts';
import type { ChatMessage } from './chat-service/chatSocket.ts';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type RequestBody = Record<string, string | number | boolean | string[] | undefined>;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface NewUser {
  login: string;
  name: string;
  password: string;
  photo?: string;
  gender?: string;
  date?: string;
}

export interface UserChanges {
  name?: string;
  password?: string;
  /** Required by the server whenever `password` is set. */
  currentPassword?: string;
  photo?: string;
}

export interface NewPost {
  imageSrc: string;
  title?: string;
  description?: string;
}

export interface PostChanges {
  title?: string;
  description?: string;
  imageSrc?: string;
}

export interface NewComment {
  content: string;
  /** The top-level comment this one answers. */
  parentId?: string;
}

const STORAGE_KEYS = {
  currentPage: 'currentPagePosts',
  filter: 'filterPosts',
  limit: 'paginationLimit'
} as const;

const POST_FILTERS: readonly PostFilter[] = ['myPosts', 'newPosts', 'oldPosts'];

function readJson(key: string): unknown {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // A corrupted value is treated as missing so the app can recover
    localStorage.removeItem(key);
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

/** Where versions before 2.1 kept the signed-in user; removed on sign-out. */
const LEGACY_CURRENT_USER_KEY = 'currentUser';
/**
 * Tabs share the session cookie but not memory. A change of user in one tab bumps
 * this key (a timestamp, nothing about the user) so the others ask the server again.
 */
const SESSION_CHANGED_KEY = 'sessionChanged';

function announceSessionChange(): void {
  localStorage.setItem(SESSION_CHANGED_KEY, String(Date.now()));
}

/**
 * Who is signed in, as last confirmed by the server. Kept in memory only:
 * the session cookie is the source of truth, and it outlives this copy.
 */
let currentUser: CurrentUser | null = null;

export function toCurrentUser(user: User): CurrentUser {
  return {
    _id: user._id,
    login: user.login,
    name: user.name,
    photo: user.photo ?? '',
    emailVerified: user.emailVerified !== false,
    isModerator: user.isModerator === true
  };
}

/** Chat history messages per request (the server's maximum). */
export const CHAT_PAGE_SIZE = 50;

/** Page size for the users and comments lists; the server allows at most 50. */
export const LIST_PAGE_SIZE = 20;

async function sendRequest<T>(
  path: string,
  method: Method,
  body?: RequestBody | FormData
): Promise<T> {
  const init: RequestInit = { method };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }

  const response = await fetch(`/api${path}`, init);
  // 204 and bodies that are not JSON come back as null
  const data: unknown = await response.json().catch(() => null);
  if (response.status === 401) {
    // The server session is gone (logged out elsewhere, expired, account deleted)
    DataService.clearSession();
    window.location.hash = '#login';
  }
  if (!response.ok) {
    const message =
      typeof data === 'object' && data !== null && 'error' in data
        ? String(data.error)
        : response.statusText;
    throw new ApiError(response.status, message);
  }
  return data as T;
}

const id = encodeURIComponent;

/** null when the record is gone (404); other failures still throw. */
async function orNull<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function pageQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

export const DataService = {
  sendRequest,

  // ---------- local state ----------
  /** After a login or profile change in this tab. */
  installCurrentUser: (user: CurrentUser): void => {
    currentUser = user;
    announceSessionChange();
  },
  getCurrent: (): CurrentUser | null => currentUser,
  /**
   * Asks the server who owns the session cookie. Call before the first render.
   * Not via sendRequest: being signed out here is normal and must not redirect
   * away from public pages such as registration.
   */
  loadCurrentUser: async (): Promise<CurrentUser | null> => {
    const response = await fetch('/api/me');
    if (response.status === 401) {
      currentUser = null;
      return null;
    }
    if (!response.ok) throw new ApiError(response.status, response.statusText);
    currentUser = toCurrentUser((await response.json()) as User);
    return currentUser;
  },
  /** The signed-in user; pages behind the login check can rely on it. */
  requireCurrent: (): CurrentUser => {
    const user = DataService.getCurrent();
    if (!user) throw new Error('No signed-in user');
    return user;
  },
  clearSession: (): void => {
    currentUser = null;
    for (const key of Object.values(STORAGE_KEYS)) localStorage.removeItem(key);
    localStorage.removeItem(LEGACY_CURRENT_USER_KEY);
    announceSessionChange();
  },
  /** Calls back when another tab signs in, signs out or changes the profile. */
  onSessionChangedElsewhere: (callback: () => void): void => {
    window.addEventListener('storage', event => {
      if (event.key === SESSION_CHANGED_KEY) callback();
    });
  },
  installCurrentPagePosts: (page: number): void => writeJson(STORAGE_KEYS.currentPage, page),
  getCurrentPagePosts: (): number | null => {
    const page = readJson(STORAGE_KEYS.currentPage);
    return typeof page === 'number' && page > 0 ? page : null;
  },
  resetCurrentPagePosts: (): void => localStorage.removeItem(STORAGE_KEYS.currentPage),
  installFilterPosts: (filter: PostFilter): void => writeJson(STORAGE_KEYS.filter, filter),
  getFilterPosts: (): PostFilter | null => {
    const filter = readJson(STORAGE_KEYS.filter);
    return POST_FILTERS.find(item => item === filter) ?? null;
  },
  installPaginationLimit: (limit: number): void => writeJson(STORAGE_KEYS.limit, limit),
  getPaginationLimit: (): number | null => {
    const limit = readJson(STORAGE_KEYS.limit);
    return typeof limit === 'number' && limit > 0 ? limit : null;
  },

  // ---------- users ----------
  /** Ends the server session; local state is cleared separately by `clearSession`. */
  signOut: () => sendRequest<null>('/session', 'DELETE'),
  /** Chat history, newest first; `before` is the id of the oldest message already shown. */
  getChatMessages: (before?: string) =>
    sendRequest<ChatMessage[]>(
      `/chat/messages${pageQuery({ limit: CHAT_PAGE_SIZE, before })}`,
      'GET'
    ),
  /** STUN/TURN servers for video calls; TURN credentials are short-lived and per user. */
  getIceServers: () => sendRequest<RTCIceServer[]>('/ice-servers', 'GET'),
  /** Everyone but the signed-in user, one page at a time; public profiles only. */
  getUsersList: (page = 1) =>
    sendRequest<UserPreview[]>(`/users${pageQuery({ page, limit: LIST_PAGE_SIZE })}`, 'GET'),
  /** Emails a reset link if the account exists; the answer is the same either way. */
  requestPasswordReset: (login: string) =>
    sendRequest<{ status: string }>('/password-resets', 'POST', { login }),
  resetPassword: (token: string, password: string) =>
    sendRequest<null>(`/password-resets/${id(token)}`, 'POST', { password }),
  /** Opens the link from the confirmation email; works without a session. */
  confirmEmail: (token: string) => sendRequest<null>(`/email-confirmations/${id(token)}`, 'POST'),
  /** Emails the signed-in user a new confirmation link. */
  resendConfirmation: () => sendRequest<{ status: string }>('/email-confirmations', 'POST'),
  /** Signs in; false for a wrong login or password. */
  findUser: async (params: { login: string; password: string }): Promise<User | false> => {
    try {
      return await sendRequest<User>('/session', 'POST', params);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return false;
      throw error;
    }
  },
  /** The full profile for yourself; for anyone else only name and photo. */
  findUserID: (userId: string) =>
    orNull(sendRequest<User | UserPreview>(`/users/${id(userId)}`, 'GET')),
  addNewUser: (user: NewUser) => sendRequest<User>('/users', 'POST', { ...user }),
  deleteUser: (userId: string) => sendRequest<null>(`/users/${id(userId)}`, 'DELETE'),
  upDataUser: (userId: string, changes: UserChanges) =>
    sendRequest<User>(`/users/${id(userId)}`, 'PATCH', { ...changes }),

  // ---------- images ----------
  /** Stores an image and returns the name to save in a profile or post. */
  uploadUserImg: async (img: File): Promise<string> => {
    const form = new FormData();
    form.append('image', img);
    return (await sendRequest<{ name: string }>('/uploads', 'POST', form)).name;
  },
  deleteUserImg: (name: string) => sendRequest<null>(`/uploads/${id(name)}`, 'DELETE'),
  /** Filters stack; `resetFiltersImg` brings back the image as it was uploaded. */
  addFiltersImg: (name: string, filter: string) =>
    sendRequest<null>(`/uploads/${id(name)}/filters`, 'POST', { filter }),
  resetFiltersImg: (name: string) => sendRequest<null>(`/uploads/${id(name)}/filters`, 'DELETE'),

  // ---------- posts ----------
  addNewPost: (post: NewPost) => sendRequest<PostWithAuthor>('/posts', 'POST', { ...post }),
  /** Newest first, one page at a time. */
  getAllPosts: (page = 1) => sendRequest<FeedPost[]>(`/posts${pageQuery({ page })}`, 'GET'),
  findPostID: (postId: string) =>
    orNull(sendRequest<PostWithAuthor>(`/posts/${id(postId)}`, 'GET')),
  deletePost: (postId: string) => sendRequest<null>(`/posts/${id(postId)}`, 'DELETE'),
  countPosts: () => sendRequest<number>('/posts/count', 'GET'),
  countMyPosts: (userId: string) =>
    sendRequest<number>(`/posts/count${pageQuery({ author: userId })}`, 'GET'),
  filterPostsId: (userId: string, page?: number, limit?: number) =>
    sendRequest<FeedPost[]>(`/posts${pageQuery({ author: userId, page, limit })}`, 'GET'),
  filterDatePosts: (page: number, limit: number, order: 'newest' | 'oldest') =>
    sendRequest<FeedPost[]>(`/posts${pageQuery({ page, limit, order })}`, 'GET'),
  editPostData: (postId: string, changes: PostChanges) =>
    sendRequest<Post>(`/posts/${id(postId)}`, 'PATCH', { ...changes }),
  /** `liked` is whether the signed-in user likes the post after this click. */
  updateLikes: (postId: string, liked: boolean) =>
    sendRequest<Post>(`/posts/${id(postId)}/likes`, liked ? 'PUT' : 'DELETE'),
  likesPostID: (postId: string) => sendRequest<PostWithLikes>(`/posts/${id(postId)}/likes`, 'GET'),

  // ---------- comments ----------
  getCommentTitle: (postId: string) => sendRequest<PostWithAuthor>(`/posts/${id(postId)}`, 'GET'),
  addNewComment: (postId: string, comment: NewComment) =>
    sendRequest<CommentWithAuthor>(`/posts/${id(postId)}/comments`, 'POST', { ...comment }),
  /** One page of top-level comments plus their replies. */
  getCommentsPost: (postId: string, page = 1) =>
    sendRequest<CommentWithAuthor[]>(
      `/posts/${id(postId)}/comments${pageQuery({ page, limit: LIST_PAGE_SIZE })}`,
      'GET'
    ),
  countCommentsPost: (postId: string) =>
    sendRequest<number>(`/posts/${id(postId)}/comments/count`, 'GET'),
  deleteComment: (commentId: string) => sendRequest<null>(`/comments/${id(commentId)}`, 'DELETE'),
  report: (target: ReportTarget, targetId: string, reason: string) =>
    sendRequest<{ _id: string }>('/reports', 'POST', { target, id: targetId, reason }),
  getNotifications: (page: number) =>
    sendRequest<AppNotification[]>(
      `/notifications${pageQuery({ page, limit: LIST_PAGE_SIZE })}`,
      'GET'
    ),
  countUnreadNotifications: () => sendRequest<number>('/notifications/unread-count', 'GET'),
  /** No ids: all of them. */
  markNotificationsRead: (ids?: string[]) =>
    sendRequest<null>('/notifications/read', 'POST', ids ? { ids } : {}),
  /** Moderators only. */
  getReports: (page: number) =>
    sendRequest<Report[]>(`/reports${pageQuery({ page, limit: LIST_PAGE_SIZE })}`, 'GET'),
  closeReport: (reportId: string) =>
    sendRequest<{ status: string }>(`/reports/${id(reportId)}`, 'PATCH', { status: 'closed' }),
  findCommentID: (commentId: string) =>
    orNull(sendRequest<Comment>(`/comments/${id(commentId)}`, 'GET')),
  editComment: (commentId: string, content: string) =>
    sendRequest<Comment>(`/comments/${id(commentId)}`, 'PATCH', { content }),
  /** `liked` is whether the user likes the comment after this click. */
  updateCommentLikes: (commentId: string, liked: boolean) =>
    sendRequest<string[]>(`/comments/${id(commentId)}/likes`, liked ? 'PUT' : 'DELETE'),
  likesCommentID: (commentId: string) =>
    sendRequest<CommentWithLikes>(`/comments/${id(commentId)}/likes`, 'GET')
};

export type DataServiceType = typeof DataService;
