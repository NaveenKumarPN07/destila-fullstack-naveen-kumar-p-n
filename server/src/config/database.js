// CSV-only mode must not need a generated Prisma client. Load it only for database use.
let client = null;
let loading = null;
export async function prisma() {
  if (client) return client;
  loading ||= import('@prisma/client').then(({PrismaClient}) => {
    if (!PrismaClient) throw new Error('Generate Prisma Client first: npm run prisma:generate');
    client = new PrismaClient();
    return client;
  }).catch(e=>{loading=null;throw e;});
  return loading;
}
export async function disconnect() {
  if (client) { await client.$disconnect(); client=null;loading=null; }
}
