import { createContext, useContext, useEffect, useState, ReactNode } from "react";
 import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export interface AuthContextType {
    session: Session | null;
    user: User | null;
    isLoading:boolean;
    signOut:() => Promise<void> ;
}
const AuthContext = createContext<AuthContextType |undefined>(undefined)

export function AuthProvider({children}:{children:ReactNode}){


const [session, setSession] = useState<Session|null>(null)
const [isLoading, setIsLoading] = useState(true)

const user = session?.user ?? null

    useEffect (() => {
        let isMounted = true
       const initSession =  async () => {
        const {data, error} = await supabase.auth.getSession()

             if(!isMounted) return
             if (error) { console.error("[useAuth] Failed to get session:" ,error)}
            setSession (data?.session ?? null);
            setIsLoading(false);   };
            initSession();

            const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
  if (!isMounted) return;
  setSession(nextSession);
  setIsLoading(false);
});
        return () => {
        isMounted = false;
        subscription.unsubscribe();
        };


    }, [])

    async function signOut  (): Promise<void> {
        const {error} = await supabase.auth.signOut();
         if (error){
            throw error;
        }
    }
        return <AuthContext.Provider value={{ session, user, isLoading, signOut }}>{children}</AuthContext.Provider>

} 


export const useAuth = () => {
    const context = useContext(AuthContext)
    if (context === undefined){
        throw new Error("useAuth must be used within an AuthProvider")
    }
    return context
}