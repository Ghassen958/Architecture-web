require('dotenv').config();
const grpc = require('@grpc/grpc-js');
const { MongoClient } = require("mongodb");
const services = require('./proto/user_grpc_pb');
const API = require("./api");
const { Registration, Metrics, serveManagement } = require("./eureka");

// Mongo Connection
const dbClient = new MongoClient(process.env.DB_URI, { useUnifiedTopology: true });
let api = null;
let database = null;

async function connectDB() {
    try {
        await dbClient.connect();
        let db = await dbClient.db(process.env.DB_NAME);
        db.command({ ping: 1 });
        console.log("Connected successfully to mongo server");
        // Create index
        await db.collection("users").createIndex({ email: 1 });

        // Init api
        database = db;
        api = new API(db, grpc);
    } catch (e) {
        console.error(e);
    }
}

async function databaseIsUp() {
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(false), 2000); });
    try {
        return await Promise.race([database.command({ ping: 1 }).then(() => true), timeout]);
    } catch (e) {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

async function main() {
    await connectDB().catch(console.dir);
    let server = new grpc.Server();
    const metrics = new Metrics();
    server.addService(services.UserSvcService, {
        register: metrics.observe("register", api.register),
        login: metrics.observe("login", api.login),
        verify: metrics.observe("verify", api.verify),
        getUser: metrics.observe("getUser", api.getUser),
    });
    let address = process.env.HOST + ":" + process.env.PORT;
    server.bindAsync(address, grpc.ServerCredentials.createInsecure(), () => {
        server.start();
        console.log("Server running at " + address);

        const httpPort = Number(process.env.MANAGEMENT_PORT || 8051);
        const registration = new Registration("user-service", Number(process.env.PORT), httpPort, databaseIsUp);
        serveManagement(httpPort, registration, metrics);
        registration.start();

        // Leave Eureka first so that no new call is sent here, then finish the current ones
        process.once("SIGTERM", async () => {
            await registration.stop();
            setTimeout(() => process.exit(0), 5000).unref();
            server.tryShutdown(() => process.exit(0));
        });
    });
}

main();
