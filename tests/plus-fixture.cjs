module.exports = async (db, email) => {
  if(process.env.NODE_ENV !== 'test' || process.env.DB_PATH !== ':memory:')throw Error('Test database required');
  const access=require('../server/plus/access').createAccess(db);
  const {code}=await access.invite({email});
  await access.redeem((await db.getUserByEmail(email)).id,code);
};
