export type VerificationProvider = {
  verify(phone: string): Promise<boolean>;
};

export const noopVerificationProvider: VerificationProvider = {
  async verify() {
    return true;
  },
};
