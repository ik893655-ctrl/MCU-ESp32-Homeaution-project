const VALID_GPIO = [
  0, 1, 2, 3, 4, 5,
  12, 13, 14, 15, 16, 17, 18, 19,
  21, 22, 23, 25, 26, 27, 32, 33,
];

function createFirmwareService(db, deviceService) {
  const { rows } = db;
  const { seedRelays } = deviceService;

  function getDeviceRelays(id) {
    seedRelays(id, 16);
    return rows(
      'SELECT relay_no,name,gpio,icon,color,state FROM relays WHERE device_id=? ORDER BY relay_no',
      [id]
    );
  }

  function firmwareFor(device, relays, serverUrl) {
    const pins = relays.map(relay => relay.gpio == null ? -1 : Number(relay.gpio));

    return `#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <WiFiManager.h>

const char* SERVER_URL = ${JSON.stringify(serverUrl)};
const char* DEVICE_KEY = ${JSON.stringify(device.device_key)};
const int relayPins[16] = { ${pins.join(', ')} };
const bool RELAY_ACTIVE_LOW = true;
unsigned long lastPoll=0; const unsigned long POLL_INTERVAL=2000;
bool relayStates[16]={false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false};

void setRelay(int relay,bool state){
 if(relay<1||relay>16)return; int i=relay-1; int pin=relayPins[i]; if(pin<0)return;
 digitalWrite(pin,RELAY_ACTIVE_LOW?(state?LOW:HIGH):(state?HIGH:LOW)); relayStates[i]=state;
 Serial.printf("Relay %d -> %s\\n",relay,state?"ON":"OFF");
}
void pollServer(){
 if(WiFi.status()!=WL_CONNECTED)return;
 HTTPClient http; String url=String(SERVER_URL)+"/api/esp/poll?firmware=ESP32-${device.id}";
 http.begin(url); http.addHeader("x-device-key",DEVICE_KEY); http.setTimeout(5000);
 int code=http.GET();
 if(code==HTTP_CODE_OK){
   String payload=http.getString(); DynamicJsonDocument doc(16000);
   if(deserializeJson(doc,payload)==DeserializationError::Ok){
     for(JsonObject r:doc["relays"].as<JsonArray>()){
       int n=r["relay_no"]|0; bool state=(r["state"]|0)==1;
       if(n>=1&&n<=16&&relayStates[n-1]!=state)setRelay(n,state);
     }
   }
 } else if(code>0){Serial.printf("HTTP %d\\n",code);} else Serial.println(http.errorToString(code));
 http.end();
}
void setupWiFi(){
 WiFiManager wm;
 if(!wm.autoConnect("ESP32-Control","12345678")){delay(1000);ESP.restart();}
 Serial.print("WiFi: ");Serial.println(WiFi.localIP());
}
void setup(){
 Serial.begin(115200); delay(500);
 for(int i=0;i<16;i++){if(relayPins[i]>=0){pinMode(relayPins[i],OUTPUT);digitalWrite(relayPins[i],RELAY_ACTIVE_LOW?HIGH:LOW);}}
 setupWiFi();
}
void loop(){
 if(WiFi.status()!=WL_CONNECTED){delay(1000);ESP.restart();return;}
 if(millis()-lastPoll>=POLL_INTERVAL){lastPoll=millis();pollServer();}
}
`;
  }

  return { VALID_GPIO, getDeviceRelays, firmwareFor };
}

module.exports = createFirmwareService;
