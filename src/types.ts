import type { Timestamp } from 'firebase/firestore';

export const STAGES = ['Veículo recebido', 'Aguardando peças', 'Em manutenção', 'Serviço concluído', 'Pronto para retirada', 'Entregue'] as const;
export const LEGACY_STAGES = ['Recebido', 'Chapeamento', 'Preparação', 'Pintura', 'Acabamento', 'Entregue'] as const;
export const stagesFor = (status: Stage): readonly Stage[] => (LEGACY_STAGES as readonly string[]).includes(status) && status !== 'Entregue' ? LEGACY_STAGES : STAGES;
export type Stage = typeof STAGES[number] | typeof LEGACY_STAGES[number] | 'Aguardando avaliação' | 'Em diagnóstico' | 'Aguardando aprovação' | 'Em testes';
export type Customer = { id: string; name: string; phone: string; ownerUid: string; deletedAt?: Timestamp; deletedBy?: string };
export type ClientAccessRequest = { id: string; email: string; linkedCustomerId?: string };
export type Vehicle = { id: string; plate: string; model: string; customerId: string; userId: string };
export type UserProfile = { role: 'client' | 'admin'; customerId?: string; mustChangePassword?: boolean; customerDeletedAt?: Timestamp; accessRevokedAt?: Timestamp; accessRevokedBy?: string };
export type RepairEvent = { stage: Stage; note: string; occurredAt: Timestamp };
export type ServiceOrder = {
  id: string;
  customerId: string;
  vehicleId: string;
  ownerUid: string;
  createdBy: string;
  publicNotes: string;
  internalNotes: string;
  legacyUid?: string;
  legacyOrderId?: string;
  customerName: string;
  phone: string;
  vehicle: string;
  plate: string;
  description: string;
  entryDate: Timestamp;
  deliveryDate: Timestamp | null;
  laborCents: number;
  partsCents: number;
  totalCents: number;
  paidCents: number;
  status: Stage;
  history: RepairEvent[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deletedAt?: Timestamp;
  deletedBy?: string;
};
export type OrderInput = Omit<ServiceOrder, 'id' | 'status' | 'history' | 'createdAt' | 'updatedAt' | 'createdBy' | 'ownerUid' | 'legacyUid' | 'legacyOrderId' | 'totalCents' | 'paidCents' | 'deletedAt' | 'deletedBy'>;
export type Movement = {
  id: string;
  kind: 'receita' | 'despesa';
  description: string;
  amountCents: number;
  orderId?: string;
  occurredAt: Timestamp;
  createdAt: Timestamp;
};
export type Attachment = {
  id: string;
  kind: 'foto' | 'nota';
  name: string;
  caption: string;
  contentType: string;
  size: number;
  occurredAt: Timestamp;
  createdAt: Timestamp;
} & (
  { storagePath: string; imageUrl?: never; documentPath?: never }
  | { imageUrl: string; storagePath?: never; documentPath?: never }
  | { documentPath: string; storagePath?: never; imageUrl?: never }
);
