export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface BucketListMember {
  id: string;
  userId: string;
  bucketListId: string;
  role: 'owner' | 'member';
  joinedAt: string;
  user: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
}

export interface BucketListItem {
  id: string;
  bucketListId: string;
  text: string;
  done: boolean;
  completedAt: string | null;
  completedById: string | null;
  imageKey?: string | null;
  imageUrl?: string | null;
  imageUploadedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BucketList {
  id: string;
  name: string;
  description: string | null;
  type: 'individual' | 'group';
  createdAt: string;
  updatedAt: string;
  members: BucketListMember[];
  items?: BucketListItem[];
  itemCount?: number;
  completedCount?: number;
}

export interface Invitation {
  id: string;
  bucketListId: string;
  invitedById: string;
  email: string;
  invitedUserId: string | null;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  bucketList: {
    id: string;
    name: string;
    description: string | null;
  };
  invitedBy: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
}

export interface WrappedSeason {
  year: number;
  phase: 'back' | 'up';
}

export interface WrappedPhoto {
  itemId: string;
  text: string;
  day: string;
  url: string;
}

export interface NorthStarCandidate {
  id: string;
  text: string;
  done: boolean;
  listName: string;
  shared: boolean;
}

export interface WrappedStory extends WrappedSeason {
  quiet: boolean;
  stars: { id: string; day: string }[];
  total: number;
  includesGroup: boolean;
  longestWait: { text: string; days: number } | null;
  spark: { text: string; days: number } | null;
  crew: { id: string; name: string; avatarUrl: string | null; count: number }[];
  topList: { name: string; count: number; starIds: string[] } | null;
  dreamerType: 'captain' | 'slow' | 'planter' | 'leaper' | null;
  season: { month: number; count: number; photos: WrappedPhoto[] } | null;
  reel: WrappedPhoto[];
  planted: number;
  waiting: { id: string; text: string }[];
  letterSealed: boolean;
  newcomer: boolean;
  northStars: { itemId: string | null; text: string; done: boolean }[];
  candidates: NorthStarCandidate[];
  /** The letter sealed a year ago, opened now */
  pastLetter: { year: number; body: string } | null;
  /** The North Stars chosen for this year, and how they turned out */
  pastNorthStars: { text: string; done: boolean; day: string | null; gone: boolean }[];
}

// API Response types
export interface ApiResponse<T> {
  data: T;
  error?: string;
}

export interface AuthMeResponse {
  user: User;
}

export interface BucketListsResponse {
  bucketLists: BucketList[];
}

export interface BucketListResponse {
  bucketList: BucketList;
}

export interface ItemResponse {
  item: BucketListItem;
}

export interface InvitationsResponse {
  invitations: Invitation[];
}

export interface InvitationResponse {
  invitation: Invitation;
}

export interface WrappedStatusResponse {
  season: WrappedSeason | null;
}

export interface WrappedStoryResponse {
  story: WrappedStory;
}

export interface MessageResponse {
  message: string;
}
