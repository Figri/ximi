import {create} from 'zustand';
export const useTimerHandoff=create<{note:string|null}>(()=>({note:null}));
export function sendTodoToTimer(note:string){useTimerHandoff.setState({note:note.slice(0,100)});}
