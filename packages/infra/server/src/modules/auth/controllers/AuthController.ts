import typia from 'typia';
import BaseController, { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Ip, Param, Query, UserAgent } from '@pollium/readable/http/params';
import { AuthenticatedRoute } from '@pollium/readable/auth/guards';
import { CurrentUser, Token } from '@pollium/readable/auth/params';
import { Middleware, RateLimit } from '@pollium/readable/http/middleware';
import authService from '@modules/auth/services/AuthService';
import sessionService from '@modules/session/services/SessionService';
import { OptionalUploadedFile } from '@shared/http/optional-upload';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import type {
    SignInInput,
    SignUpInput,
    UpdatePasswordInput,
    UpdateAccountInput
} from '@volt/contracts/modules/auth/http';
import type { UploadedFile } from '@pollium/readable/http/params';
import type { IValidation } from 'typia';

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

// The account is updated from a JSON body, or from a form that carries only the new avatar.
const accountUpdateBody = (input: unknown): IValidation<UpdateAccountInput> =>
    typia.misc.validatePrune<UpdateAccountInput>(input ?? {});

export default class AuthController extends BaseController {
    @Route(authRoutes.signIn)
    @RateLimit({
        max: 15,
        window: '15m'
    })
    signIn(
        @Body() input: SignInInput,
        @Ip() ip: string,
        @UserAgent() userAgent = ''
    ){
        return authService.signIn(input, {
            ip,
            userAgent
        });
    }

    @Route(authRoutes.signOut)
    @Middleware(AuthenticatedRoute)
    async signOut(@Token() token: string): Promise<void> {
        await sessionService.endSession(token);
    }

    @Route(authRoutes.localSignIn)
    @RateLimit({
        max: 15,
        window: '15m'
    })
    localSignIn(
        @Ip() ip: string,
        @UserAgent() userAgent = ''
    ){
        return authService.localSignIn({
            ip,
            userAgent
        });
    }

    @Route(authRoutes.signUp)
    @Status(201)
    signUp(
        @Body() input: SignUpInput,
        @Ip() ip: string,
        @UserAgent() userAgent = ''
    ){
        return authService.signUp(input, {
            ip,
            userAgent
        });
    }

    @Route(authRoutes.checkEmail)
    checkEmail(@Param('email') email: string) {
        return authService.checkEmail(email);
    }

    @Route(authRoutes.oauthProviders)
    getOAuthProviders() {
        return authService.getOAuthProviders();
    }

    @Route(authRoutes.guestIdentity)
    getGuestIdentity(@Query('seed') seed: string) {
        return authService.getGuestIdentity(seed);
    }

    @Route(authRoutes.passwordInfo)
    @Middleware(AuthenticatedRoute)
    getPasswordInfo(@CurrentUser() userId: string) {
        return authService.getPasswordInfo(userId);
    }

    @Route(authRoutes.updatePassword)
    @Middleware(AuthenticatedRoute)
    @RateLimit({
        max: 5,
        window: '15m'
    })
    updatePassword(
        @CurrentUser() userId: string,
        @Body() input: UpdatePasswordInput,
        @Ip() ip: string,
        @UserAgent() userAgent = ''
    ) {
        return authService.updatePassword(userId, input, {
            ip,
            userAgent
        });
    }

    @Route(authRoutes.getMyAccount)
    @Middleware(AuthenticatedRoute)
    getMyAccount(@CurrentUser() userId: string) {
        return authService.getMyAccount(userId);
    }

    @Route(authRoutes.updateMyAccount)
    @Middleware(AuthenticatedRoute)
    updateMyAccount(
        @CurrentUser() userId: string,
        @Body(accountUpdateBody) input: UpdateAccountInput,
        @OptionalUploadedFile({
            field: 'avatar',
            maxBytes: AVATAR_MAX_BYTES,
            accept: 'image/*'
        }) avatar: UploadedFile | undefined
    ){
        return authService.updateAccount(userId, input, avatar);
    }

    @Route(authRoutes.deleteMyAccount)
    @Middleware(AuthenticatedRoute)
    async deleteMyAccount(@CurrentUser() userId: string): Promise<void> {
        await authService.deleteAccount(userId);
    }
}
