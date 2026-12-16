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
  User,
  UserPreview
} from '../../types.ts';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type RequestBody = Record<string, string | number | boolean | Blob | undefined>;
type Method = 'GET' | 'POST' | 'DELETE';

export interface NewUser {
  login: string;
  name: string;
  password: string;
  foto?: string;
  gender?: string;
  date?: string;
}

export interface UserChanges {
  _id: string;
  name?: string;
  password?: string;
  /** Required by the server whenever `password` is set. */
  currentPassword?: string;
  foto?: string;
}

export interface NewPost {
  imageSrc: string;
  titlePost?: string;
  descriptionPost?: string;
}

export interface PostChanges {
  _id: string;
  titlePost?: string;
  descriptionPost?: string;
  imageSrc?: string;
}

export interface NewComment {
  content: string;
  post: string;
  commentID?: string;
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
  return { _id: user._id, login: user.login, name: user.name, foto: user.foto ?? '' };
}

/** Page size for the users and comments lists; the server allows at most 50. */
export const LIST_PAGE_SIZE = 20;

async function sendRequest<T>(path: string, method: Method, body?: RequestBody): Promise<T> {
  const init: RequestInit = { method };
  if (body) {
    const formData = new FormData();
    for (const [key, value] of Object.entries(body)) {
      if (value === undefined) continue;
      formData.append(key, value instanceof Blob ? value : String(value));
    }
    init.body = formData;
  }

  const response = await fetch(`/api${path}`, init);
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
  signOut: () => sendRequest<string>('/logout', 'POST'),
  /** Public profiles only: name and photo. */
  /** STUN/TURN servers for video calls; TURN credentials are short-lived and per user. */
  getIceServers: () => sendRequest<RTCIceServer[]>('/ice-servers', 'GET'),
  /** Everyone but the signed-in user, one page at a time. */
  getUsersList: (page = 1) =>
    sendRequest<UserPreview[]>(`/get-users-list?page=${page}&limit=${LIST_PAGE_SIZE}`, 'GET'),
  findUser: (params: { login: string; password: string }) =>
    sendRequest<User | false>('/get-user', 'POST', params),
  /** The full profile for yourself; for anyone else only name and photo. */
  findUserID: (id: string) =>
    sendRequest<User | UserPreview | false>('/get-user-id', 'POST', { _id: id }),
  addNewUser: (user: NewUser) => sendRequest<User>('/new-user', 'POST', { ...user }),
  deleteUser: (id: string) => sendRequest<string>('/delete-user', 'DELETE', { _id: id }),
  upDataUser: (user: UserChanges) => sendRequest<User>('/change-user', 'POST', { ...user }),

  // ---------- images ----------
  uploadUserImg: (img: File) => sendRequest<string>('/upload-img', 'POST', { foto: img }),
  deleteUserImg: (img: string) => sendRequest<string>('/delete-img', 'DELETE', { img }),
  addFiltersImg: (src: string, filter: string) =>
    sendRequest<string>('/img-filter-add', 'POST', { imgSrc: src, imgFilter: filter }),

  // ---------- posts ----------
  addNewPost: (post: NewPost) => sendRequest<PostWithAuthor>('/new-post', 'POST', { ...post }),
  getAllPosts: () => sendRequest<FeedPost[]>('/get-all-posts', 'GET'),
  findPostID: (id: string) => sendRequest<Post | null>('/get-post', 'POST', { _id: id }),
  deletePost: (id: string) => sendRequest<string>('/delete-post', 'DELETE', { _id: id }),
  countPosts: () => sendRequest<number>('/get-count-posts', 'GET'),
  countMyPosts: (id: string) => sendRequest<number>('/get-count-my-posts', 'POST', { _id: id }),
  filterPostsId: (id: string, page?: number, limit?: number) =>
    sendRequest<FeedPost[]>('/get-posts-id', 'POST', { _id: id, currentPage: page, limit }),
  filterDatePosts: (page: number, limit: number, filter: 1 | -1) =>
    sendRequest<FeedPost[]>('/get-date-posts', 'POST', { currentPage: page, limit, filter }),
  editPostData: (post: PostChanges) => sendRequest<Post>('/edit-post', 'POST', { ...post }),
  /** `liked` is whether the signed-in user likes the post after this click. */
  updateLikes: (id: string, liked: boolean) =>
    sendRequest<Post>('/update-likes', 'POST', { _id: id, liked }),
  likesPostID: (id: string) => sendRequest<PostWithLikes>('/get-post-likes', 'POST', { _id: id }),

  // ---------- comments ----------
  getCommentTitle: (id: string) =>
    sendRequest<PostWithAuthor>('/get-comment-title', 'POST', { _id: id }),
  addNewComment: (comment: NewComment) =>
    sendRequest<CommentWithAuthor>('/new-comment', 'POST', { ...comment }),
  /** One page of top-level comments plus their replies. */
  getCommentsPost: (id: string, page = 1) =>
    sendRequest<CommentWithAuthor[]>('/get-comments-post', 'POST', {
      _id: id,
      currentPage: page,
      limit: LIST_PAGE_SIZE
    }),
  countCommentsPost: (id: string) =>
    sendRequest<number>('/get-count-comments', 'POST', { _id: id }),
  deleteComment: (id: string) => sendRequest<string>('/delete-comment', 'DELETE', { _id: id }),
  findCommentID: (id: string) => sendRequest<Comment | null>('/get-comment', 'POST', { _id: id }),
  editComment: (id: string, content: string) =>
    sendRequest<Comment>('/edit-comment', 'POST', { _id: id, content }),
  /** `liked` is whether the user liked the comment before this click. */
  updateCommentLikes: (id: string, liked: boolean) =>
    sendRequest<string[]>('/update-comment-likes', 'POST', { _id: id, flag: liked }),
  likesCommentID: (id: string) =>
    sendRequest<CommentWithLikes>('/get-comment-likes', 'POST', { _id: id })
};

export type DataServiceType = typeof DataService;
