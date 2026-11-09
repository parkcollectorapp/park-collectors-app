import { Link } from 'wouter';

/** Link only our listing paths; arbitrary chat content remains plain text. */
export function ChatMessageText({text}:{text:string}) {
  return <>{text.split(/(\/listings\/[1-9]\d*(?!\d))/g).map((part,index)=>
    /^\/listings\/[1-9]\d*$/.test(part)
      ? <Link key={index} href={part} className="text-link">View Marketplace listing</Link> : part)}</>;
}
