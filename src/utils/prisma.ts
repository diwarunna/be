import { PrismaClient } from '@prisma/client';

// Singleton instance
const prisma = new PrismaClient();

export default prisma;
