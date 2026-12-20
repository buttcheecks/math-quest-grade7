import { SQL } from 'bun';
import type { Database } from 'bun:sqlite';
import { openDatabase, cleanupAfterRestart } from './db';

export function supabase(){
  const host=process.env.MATHQUEST_POOLER;
  const project=process.env.MATHQUEST_PROJECT;
  const password=process.env.MATHQUEST_DB_PASSWORD;
  if(!host||!/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)||
    !project||!/^[a-z0-9]{20}$/.test(project)||!password||!/^[a-f0-9]{64}$/.test(password))
    throw Error('Missing or invalid Supabase session pooler configuration');
  return new SQL(`postgres://mq_server.${project}:${password}@${host}:5432/postgres?sslmode=verify-full`,
    {max:1,connectionTimeout:10,idleTimeout:30,prepare:false});
}

type Row={bucket:string;position_id:number;payload:string|null};
type Head={version:number;revision:string;records:number};
export type Persistence={flush:()=>Promise<void>;failed:()=>boolean};

// The server uses the same SQLite constraints and transactions locally and on
// Render. Only committed changes reach this TEMP table; a rollback undoes them.
function tables(db:Database){
  const names=db.query(`SELECT name FROM sqlite_schema WHERE type='table'
    AND name NOT LIKE 'sqlite_%' AND name!='schema_migrations'`).all() as {name:string}[];
  return new Map(names.map(({name})=>{
    const columns=db.query(`PRAGMA table_info("${name}")`).all().map(c=>(c as {name:string}).name);
    const fields=columns.map(c=>`"${c}"`).join(',');
    return [name,{
      read:db.query(`SELECT ${fields} FROM "${name}" WHERE rowid=?`),
      insert:db.query(`INSERT INTO "${name}"(rowid,${fields}) VALUES(?,${columns.map(()=>'?').join(',')})`),
      size:columns.length,
    }];
  }));
}

function encode(values:unknown[]){
  return Buffer.from(Bun.deflateSync(Buffer.from(JSON.stringify(values)))).toString('base64');
}

async function restore(sql:SQL){
  const db=openDatabase(':memory:');
  const schema=tables(db);
  const version=(db.query('PRAGMA user_version').get() as {user_version:number}).user_version;
  // Page through a consistent snapshot. Do not claim the writer revision until
  // the local copy passes constraints and the row count agrees.
  let count=0;
  const revision=await sql.begin(async tx=>{
    await tx`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`;
    const [head]=await tx`SELECT * FROM math_quest.head` as Head[];
    if(!head||head.version!==version)throw Error('Missing or incompatible cloud database');
    let bucket='',position=0;
    db.exec('BEGIN; PRAGMA defer_foreign_keys=ON');
    for(;;){
      const page=await tx`SELECT bucket,position_id,payload FROM math_quest.records
        WHERE (bucket,position_id)>(${bucket},${position}::bigint)
        ORDER BY bucket,position_id LIMIT 128`;
      if(!page.length)break;
      for(const row of page){
        bucket=row.bucket;position=Number(row.position_id);
        const table=schema.get(bucket);
        const values=JSON.parse(Buffer.from(Bun.inflateSync(Buffer.from(row.payload,'base64'))).toString());
        if(!table||!Number.isSafeInteger(position)||!Array.isArray(values)||values.length!==table.size)
          throw Error('Invalid cloud record');
        table.insert.run(position,...values);
        count++;
      }
    }
    db.exec('COMMIT');
    if(count!==head.records||db.query('PRAGMA foreign_key_check').get())throw Error('Incomplete cloud restore');
    return head.revision;
  });
  return {db,schema,version,count,revision};
}

// Read a consistent copy without taking ownership from the running service.
export async function snapshot(sql:SQL){
  return (await restore(sql)).db;
}

export async function cloudDatabase(sql:SQL,importFrom?:Database){
  const restored=await restore(sql);
  const {db,schema,version}=restored;
  let {count,revision}=restored;
  db.exec(`PRAGMA recursive_triggers=ON;
    CREATE TEMP TABLE dirty(bucket TEXT,position_id INTEGER,PRIMARY KEY(bucket,position_id)) WITHOUT ROWID;`);
  for(const name of schema.keys()){
    for(const [operation,ref] of [['INSERT','NEW'],['UPDATE','NEW'],['DELETE','OLD']]){
      db.exec(`CREATE TEMP TRIGGER "track_${name}_${operation}" AFTER ${operation} ON "${name}"
        BEGIN INSERT INTO dirty VALUES('${name}',${ref}.rowid) ON CONFLICT DO NOTHING; END;`);
    }
  }
  const pending=db.query('SELECT bucket,position_id FROM dirty');
  const clear=db.query('DELETE FROM dirty');
  const total=db.query([...schema.keys()].map(name=>`SELECT count(*) FROM "${name}"`).join(' UNION ALL '));
  if(importFrom){
    if(count!==0)throw Error('Refusing to merge into a populated project');
    importFrom.transaction(()=>{
      if(importFrom.query('PRAGMA user_version').values()[0][0]!==version)
        throw Error('Import requires the same schema version');
      db.transaction(()=>{
        db.exec('PRAGMA defer_foreign_keys=ON');
        for(const [name,table] of schema){
          for(const values of importFrom.query(`SELECT rowid,* FROM "${name}"`).values()){
            table.insert.run(...values as (number|string|null)[]);
          }
        }
      })();
    })();
  }
  // New deployments take over only if nothing changed during restoration.
  const claimed=await sql`UPDATE math_quest.head SET revision=gen_random_uuid()
    WHERE revision=${revision} RETURNING revision`;
  if(!claimed.length)throw Error('Cloud records changed during restore; retry startup');
  revision=claimed[0].revision;
  async function save(){
    const changes=pending.all() as Row[];
    if(!changes.length){
      const [head]=await sql`SELECT revision FROM math_quest.head`;
      if(head?.revision!==revision)throw Error('Cloud revision changed');
      return;
    }
    for(const row of changes){
      const values=schema.get(row.bucket)!.read.values(row.position_id)[0];
      row.payload=values?encode(values):null;
    }
    count=total.values().reduce((n,[size])=>n+Number(size),0);
    clear.run();
    const next=crypto.randomUUID();
    await sql.begin(async tx=>{
      const claimed=await tx`UPDATE math_quest.head SET revision=${next},records=${count}
        WHERE revision=${revision} RETURNING revision`;
      if(!claimed.length)throw Error('Another server has committed');
      for(let i=0;i<changes.length;i+=128){
        const data=JSON.stringify(changes.slice(i,i+128));
        await tx`WITH batch AS (SELECT * FROM json_to_recordset(${data}::json)
            AS r(bucket text,position_id bigint,payload text)),
          removed AS (DELETE FROM math_quest.records x USING batch b
            WHERE b.payload IS NULL AND x.bucket=b.bucket AND x.position_id=b.position_id)
          INSERT INTO math_quest.records SELECT * FROM batch WHERE payload IS NOT NULL
          ON CONFLICT(bucket,position_id) DO UPDATE SET payload=excluded.payload`;
      }
    });
    revision=next;
  }
  // Never serve a successful response from a divergent or unconfirmed copy.
  // A failed instance stays unhealthy until Render replaces it from Postgres.
  let failed=false;
  let chain=Promise.resolve();
  let batch:Promise<void>|undefined;
  function flush(){
    // All callers in this turn (e.g. each seat in a room) share one commit.
    if(batch)return batch;
    batch=chain=chain.then(()=>{
      batch=undefined;
      return save();
    }).catch(()=>{
      if(!failed)console.error('Cloud persistence unavailable; restart from the durable database.');
      failed=true;
      throw Error('Cloud persistence unavailable');
    });
    return chain;
  }
  cleanupAfterRestart(db);
  if(importFrom || pending.get())await flush();
  return {db,flush,failed:()=>failed};
}
