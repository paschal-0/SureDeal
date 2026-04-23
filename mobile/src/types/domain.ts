import type { EscrowStatus, TransactionStatus, TransactionType } from "./enums";

export interface EscrowParty {
  id: string;
  name: string | null;
  email: string;
  image?: string | null;
}

export interface EscrowRecord {
  id: string;
  title: string;
  description: string | null;
  amount: string;
  fee: string;
  currency: string;
  status: EscrowStatus;
  category: string;
  feePayer?: "BUYER" | "SELLER";
  buyerId: string;
  sellerId: string;
  buyer: EscrowParty;
  seller: EscrowParty;
  paymentReference?: string | null;
  paymentMethod?: string | null;
  paymentUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  fundedAt?: string | null;
  deliveredAt?: string | null;
  completedAt?: string | null;
  settledAt?: string | null;
}

export interface EscrowListResponse {
  escrows: EscrowRecord[];
  total: number;
  page: number;
  totalPages: number;
}

export interface EscrowDetailDispute {
  id: string;
  reason: string;
  description: string;
  status: string;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface EscrowDetailResponse {
  escrow: EscrowRecord & {
    disputes: EscrowDetailDispute[];
    transactions: TransactionRecord[];
  };
}

export interface FundEscrowResponse {
  message: string;
  paymentUrl: string;
  reference: string;
  amountKobo: string;
}

export interface VerifyCounterpartyResponse {
  canProceed: boolean;
  message: string;
  pendingInvite: {
    id: string;
    createdAt: string;
    expiresAt: string | null;
  } | null;
}

export interface CreateEscrowResponse {
  message: string;
  escrow?: EscrowRecord;
  invitationSent?: boolean;
  invitationEmailDispatched?: boolean;
  invitationEmailError?: string;
  invite?: {
    id: string;
    counterpartyEmail: string;
    initiatorRole: "buyer" | "seller";
    expectedCounterpartyRole: "buyer" | "seller";
    title: string;
    amount: string;
    expiresAt: string | null;
    registerUrl: string;
  };
}

export interface TransactionRecord {
  id: string;
  escrowId?: string | null;
  userId: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: string;
  currency: string;
  reference: string;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  escrow?: {
    id: string;
    title: string;
    status: string;
  } | null;
}

export interface TransactionsResponse {
  transactions: TransactionRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface NotificationRecord {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  link?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface NotificationsResponse {
  notifications: NotificationRecord[];
  unreadCount: number;
  total: number;
  page: number;
  totalPages: number;
}

export interface DisputeThreadAttachment {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  moderationStatus: string;
  moderationReason: string | null;
  uploadedById: string;
  createdAt: string;
  downloadUrl: string;
}

export interface DisputeThreadMessage {
  id: string;
  authorRole: "BUYER" | "SELLER" | "ADMIN";
  author: {
    id: string;
    name: string | null;
    email: string;
  };
  message: string;
  metadata: Record<string, unknown>;
  attachments: DisputeThreadAttachment[];
  createdAt: string;
}

export interface DisputeThreadEvent {
  id: string;
  eventType: string;
  title: string;
  detail: string;
  actor: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DisputeThreadParticipant {
  userId: string;
  role: "BUYER" | "SELLER" | "ADMIN";
  name: string | null;
  email: string | null;
  unreadCount: number;
  isOnline: boolean;
  isTyping: boolean;
  dueAt: string | null;
  dueInSeconds: number | null;
}

export interface DisputeThreadResponse {
  dispute: {
    id: string;
    escrowId: string;
    escrowTitle: string;
    status: string;
    canPost: boolean;
    firstResponseDueAt: string | null;
    evidenceDueAt: string | null;
    resolutionDueAt: string | null;
    assignedAdminId: string | null;
  };
  messages: DisputeThreadMessage[];
  events: DisputeThreadEvent[];
  participants: DisputeThreadParticipant[];
  unreadCount: number;
  version: string;
}

export interface CreateDisputeMessageResponse {
  message: string;
  item: DisputeThreadMessage;
}

export interface UploadDisputeAttachmentResponse {
  message: string;
  attachment: DisputeThreadAttachment;
}

export interface UserProfile {
  id: string;
  name: string | null;
  bio: string | null;
  email: string;
  phone: string | null;
  role: string;
  kycStatus: string;
  mfaEnabled: boolean;
  bankName: string | null;
  bankAccountNo: string | null;
  bankAccountName: string | null;
  bankCode: string | null;
  createdAt?: string;
}

export interface UserProfileResponse {
  user: UserProfile;
  message?: string;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  updatedAt?: string | null;
}

export interface NotificationPreferencesResponse {
  preferences: NotificationPreferences;
  message?: string;
}

export interface KycProviderSession {
  provider: string;
  sessionId: string;
  iframeUrl: string | null;
  reference: string | null;
  expiresAt: string | null;
}

export interface KycSessionResponse {
  userId?: string;
  kycStatus: string;
  session?: KycProviderSession | null;
  message?: string;
}

export interface EscrowEvidenceRecord {
  id: string;
  escrowId: string;
  uploadedById: string;
  fileUrl: string;
  fileHash: string;
  fileType: string;
  evidenceType: string | null;
  captureStage: string;
  capturedAt: string | null;
  fileName: string;
  description: string | null;
  createdAt: string;
  downloadUrl?: string;
}

export interface EscrowEvidenceListResponse {
  evidence: EscrowEvidenceRecord[];
}

export interface EscrowEvidenceUploadResponse {
  message: string;
  evidence: EscrowEvidenceRecord;
  receipt?: {
    receiptId: string;
    payloadHash: string;
    signature: string;
    issuedAtIso: string;
  };
}
