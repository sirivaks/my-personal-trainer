import type {Account, Snapshot} from './models';

export type Collection = Exclude<keyof Snapshot, 'days'>;

export interface SessionAccess {
 account():Promise<Account|null>;
 signOut():Promise<void>;
 onSessionChange(listener:(account:Account|null)=>void):()=>void;
}

export interface RecordStore {
 read(account:string):Promise<Snapshot>;
 save<K extends Collection>(account:string,kind:K,row:Snapshot[K][number]):Promise<void>;
 remove(account:string,kind:Collection,id:string):Promise<void>;
}
