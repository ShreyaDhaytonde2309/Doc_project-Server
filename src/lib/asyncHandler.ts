import type { NextFunction, Request, Response } from "express";

type AsyncRouteHandler<Params, ResBody, ReqBody> = (
  req: Request<Params, ResBody, ReqBody>,
  res: Response<ResBody>,
  next: NextFunction
) => Promise<unknown>;

export function asyncHandler<Params = object, ResBody = unknown, ReqBody = unknown>(
  handler: AsyncRouteHandler<Params, ResBody, ReqBody>
) {
  return (req: Request<Params, ResBody, ReqBody>, res: Response<ResBody>, next: NextFunction) => {
    handler(req, res, next).catch(next);
  };
}
