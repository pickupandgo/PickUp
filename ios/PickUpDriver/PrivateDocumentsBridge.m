#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(PrivateDocuments, NSObject)
RCT_EXTERN_METHOD(open:(NSString *)url mime:(NSString *)mime ttlMs:(double)ttlMs
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(render:(NSString *)handle pageIndex:(NSInteger)pageIndex requestedWidth:(NSInteger)requestedWidth
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(clear)
RCT_EXTERN_METHOD(secureScreen:(BOOL)enabled)
@end

@interface RCT_EXTERN_MODULE(OnboardingFiles, NSObject)
RCT_EXTERN_METHOD(stageTemporary:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(removeTemporary:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(pruneTemporary:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
