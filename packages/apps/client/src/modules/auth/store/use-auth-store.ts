import { clearCurrentUserQueryData, fetchCurrentUser } from '@/modules/auth/hooks/queries';
import { clearSocketSession, updateSocketAuthToken } from '@/modules/socket/services/socket-auth-session';
import { resetTeamSessionState } from '@/modules/team/store/team/use-team-store';
import { session } from '@pollium/readable-react/session/session';
import { create } from 'zustand';
import authService from '@/modules/auth/api/service';
import systemService from '@/modules/system/api/service';

const tryLocalAutoLogin = async (): Promise<string | null> => {
    try{
        const { mode } = await systemService.getDeploymentConfig({});
        if(mode !== 'local'){
            return null;
        }
        const { token } = await authService.localSignIn({});
        return token;
    }catch{
        return null;
    }
};

interface AuthStore{
    isLoading: boolean;
    isInitialized: boolean;
    hasToken: boolean;
    initializeAuth: () => Promise<void>;
    markAuthenticated: (token: string | null) => void;
    signOut: () => void;
}

export const useAuthStore = create<AuthStore>((set) => {
    const markSignedIn = () => set({
        isInitialized: true,
        isLoading: false,
        hasToken: true
    });

    const markSignedOut = async () => {
        clearSocketSession();
        resetTeamSessionState();
        await clearCurrentUserQueryData();
        set({
            isInitialized: true,
            isLoading: false,
            hasToken: false
        });
    };

    return {
        isLoading: false,
        isInitialized: false,
        hasToken: false,

        initializeAuth: async () => {
            let token = session.token;

            if(!token){
                const localToken = await tryLocalAutoLogin();
                if(localToken){
                    session.start(localToken);
                    token = localToken;
                }
            }

            updateSocketAuthToken(token);

            if(!token){
                await markSignedOut();
                return;
            }

            set({
                isLoading: true,
                hasToken: true
            });

            try{
                await fetchCurrentUser();
                markSignedIn();
            }catch{
                session.end();
                const localToken = await tryLocalAutoLogin();
                if(localToken){
                    session.start(localToken);
                    updateSocketAuthToken(localToken);
                    try{
                        await fetchCurrentUser();
                        markSignedIn();
                        return;
                    }catch{
                        session.end();
                    }
                }

                await markSignedOut();
            }
        },

        markAuthenticated: (token) => {
            if (token) {
                session.start(token);
            } else {
                session.end();
            }

            updateSocketAuthToken(token);

            set({
                isInitialized: true,
                isLoading: false,
                hasToken: Boolean(token)
            });
        },

        signOut: () => {
            session.end();
            clearSocketSession();
            resetTeamSessionState();
            clearCurrentUserQueryData().catch(() => undefined);
            set({
                isInitialized: false,
                isLoading: false,
                hasToken: false
            });
            window.location.href = '/auth/sign-in';
        }
    };
});
